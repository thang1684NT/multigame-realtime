import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { dirname } from 'node:path'

/** A bounded, serialized UCI session. Callers send only validated engine commands. */
export class UciProcess {
  private child?: ChildProcessWithoutNullStreams
  private buffer = ''
  private tail = Promise.resolve()
  private count = 0
  private closed = false
  private waiter?: { accept: (line: string) => boolean; resolve: () => void; reject: (error: Error) => void }
  private listener?: (line: string) => void
  private readonly exits = new Set<Promise<void>>()
  readonly options = new Set<string>()

  constructor(readonly executable: string, private readonly args: string[] = []) {}

  run<T>(work: (engine: UciProcess) => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Máy chủ đang dừng.'))
    if (this.count >= 64) return Promise.reject(new Error('Hàng đợi bot đã đầy.'))
    this.count++
    const task = this.tail.then(async () => {
      if (this.closed) throw new Error('Máy chủ đang dừng.')
      try { await this.boot(); return await work(this) }
      catch { await this.reset(); throw new Error('Bot tạm thời không phản hồi.') }
    })
    this.tail = task.then(() => {}, () => {}).finally(() => { this.count-- })
    return task
  }

  send(command: string) {
    if (/[\r\n]/.test(command) || command.length > 65536) throw new Error('Lệnh engine không hợp lệ.')
    this.child?.stdin.write(command + '\n')
  }

  async until(command: string, accept: (line: string) => boolean, timeout = 5000, listener?: (line: string) => void) {
    if (this.waiter) throw new Error('Engine đang xử lý yêu cầu khác.')
    this.listener = listener
    try {
      await new Promise<void>((resolve, reject) => {
        const finish = (error?: Error) => {
          clearTimeout(timer); this.waiter = undefined
          if (error) reject(error); else resolve()
        }
        const timer = setTimeout(() => finish(new Error('Engine quá thời gian phản hồi.')), timeout)
        this.waiter = { accept, resolve: () => finish(), reject: error => finish(error) }
        try { this.send(command) } catch (error) { finish(error instanceof Error ? error : new Error('Lệnh engine không hợp lệ.')) }
      })
    } finally { this.listener = undefined }
  }

  private async boot() {
    if (this.child) return
    this.buffer = ''; this.options.clear()
    const child = spawn(this.executable, this.args, { cwd: dirname(this.executable), shell: false, windowsHide: true,
      env: process.platform === 'win32'
        ? { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP }
        : { TMPDIR: process.env.TMPDIR } })
    this.child = child
    const exited = new Promise<void>(resolve => { child.once('close', () => resolve()) })
    this.exits.add(exited)
    void exited.then(() => this.exits.delete(exited))
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      if (this.child !== child) return
      this.buffer += chunk
      if (this.buffer.length > 131072) { void this.reset(); return }
      let end: number
      while ((end = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, end).trim()
        this.buffer = this.buffer.slice(end + 1)
        this.listener?.(line)
        if (this.waiter?.accept(line)) this.waiter.resolve()
      }
    })
    child.stderr.resume()
    const failed = () => { if (this.child === child) void this.reset() }
    child.on('error', failed); child.on('exit', failed)
    child.stdin.on('error', failed); child.stdout.on('error', failed)
    await this.until('uci', line => line === 'uciok', 5000, line => {
      const option = line.match(/^option name (.+?) type /)
      if (option) this.options.add(option[1])
    })
    this.option('Threads', '1'); this.option('Hash', '32'); this.option('Ponder', 'false')
    await this.until('isready', line => line === 'readyok')
  }

  option(name: string, value: string) { if (this.options.has(name)) this.send(`setoption name ${name} value ${value}`) }

  private async reset() {
    const child = this.child
    this.child = undefined
    this.waiter?.reject(new Error('Engine đã dừng.'))
    child?.kill()
    await Promise.all([...this.exits])
  }

  async close() { this.closed = true; await this.reset() }
}
