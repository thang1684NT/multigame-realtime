import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomInt } from 'node:crypto'
import { chessPosition, type ChessState } from '../../game-engines/chess/chess.engine.js'

type Candidate = { move: string; score: number }
type Task = {
  state: ChessState; elo: number; valid: () => boolean
  resolve: (move: string | undefined) => void; reject: (error: Error) => void
}

export function stockfishPath() {
  const local = fileURLToPath(new URL('../../../.cache/stockfish/', import.meta.url))
  const executable = process.platform === 'win32' ? 'stockfish.exe' : 'stockfish'
  return process.env.STOCKFISH_PATH || local + executable
}

/** One UCI process, one search at a time. No database or credentials are sent to it. */
export class StockfishService {
  private process?: ChildProcessWithoutNullStreams
  private queue: Task[] = []
  private active = false
  private closed = false
  private wait?: { accept: (line: string) => boolean; resolve: () => void; reject: (error: Error) => void }
  private buffer = ''
  private onLine?: (line: string) => void
  readonly executable: string

  constructor(executable = stockfishPath()) { this.executable = executable }
  get available() { return !this.closed && existsSync(this.executable) }

  choose(state: ChessState, elo: number, valid: () => boolean = () => true): Promise<string | undefined> {
    if (!this.available) return Promise.reject(new Error('Stockfish chưa được cài trên máy chủ.'))
    if (this.queue.length >= 64) return Promise.reject(new Error('Hàng đợi bot đã đầy.'))
    return new Promise((resolve, reject) => {
      this.queue.push({ state: structuredClone(state), elo, valid, resolve, reject })
      void this.drain()
    })
  }

  private send(command: string) { this.process?.stdin.write(command + '\n') }
  private async until(command: string, accept: (line: string) => boolean, timeout = 5000) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.wait = undefined
        reject(new Error('Stockfish quá thời gian phản hồi.'))
      }, timeout)
      this.wait = {
        accept,
        resolve: () => { clearTimeout(timer); this.wait = undefined; resolve() },
        reject: error => { clearTimeout(timer); this.wait = undefined; reject(error) }
      }
      this.send(command)
    })
  }

  private async boot() {
    if (this.process) return
    const child = spawn(this.executable, [], { windowsHide: true, shell: false,
      env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP } : {} })
    this.process = child
    this.buffer = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      if (this.buffer.length > 131072) this.buffer = this.buffer.slice(-65536)
      let end: number
      while ((end = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, end).trim()
        this.buffer = this.buffer.slice(end + 1)
        this.onLine?.(line)
        if (this.wait?.accept(line)) this.wait.resolve()
      }
    })
    child.stderr.resume()
    const failed = () => {
      if (this.process !== child) return
      this.process = undefined
      this.wait?.reject(new Error('Stockfish đã dừng.'))
      child.kill()
    }
    child.stdin.on('error', failed)
    child.stdout.on('error', failed)
    child.on('error', failed)
    child.on('exit', failed)
    await this.until('uci', line => line === 'uciok')
    this.send('setoption name Threads value 1')
    this.send('setoption name Hash value 32')
    this.send('setoption name Ponder value false')
    await this.until('isready', line => line === 'readyok')
  }

  private async search(task: Task) {
    await this.boot()
    if (!task.valid()) return
    const chess = chessPosition(task.state)
    if (chess.isGameOver()) return
    const elo = Math.max(500, Math.min(3000, task.elo))
    const candidates = new Map<number, Candidate>()
    let best: string | undefined
    this.onLine = line => {
      if (line.startsWith('bestmove ')) best = line.split(' ')[1]
      const info = line.match(/multipv (\d+) score (cp|mate) (-?\d+).* pv ([a-h][1-8][a-h][1-8][qrbn]?)/)
      if (info) candidates.set(Number(info[1]), {
        move: info[4], score: info[2] === 'mate' ? Math.sign(Number(info[3])) * 100000 : Number(info[3])
      })
    }
    this.send('ucinewgame')
    this.send('setoption name UCI_LimitStrength value false')
    this.send('setoption name Skill Level value ' + Math.round((elo - 500) / 125))
    this.send('setoption name MultiPV value ' + (elo < 1320 ? 8 : 4))
    await this.until('isready', line => line === 'readyok')
    // Send the initial position plus full legal history to preserve repetition information.
    const history = chess.history({ verbose: true })
    const initialFen = task.state.pgn.match(/^\[FEN "([^"]+)"\]/m)?.[1]
    const useCurrent = !history.length || task.state.moves.includes('--')
    this.send('position ' + (useCurrent ? 'fen ' + chess.fen() : initialFen ? 'fen ' + initialFen : 'startpos') +
      (!useCurrent && history.length ? ' moves ' + history.map(move => move.from + move.to + (move.promotion ?? '')).join(' ') : ''))
    const remaining = task.state.remaining[task.state.turn]
    const budget = Math.min(Math.round(150 + (elo - 500) * 0.26), remaining < 0 ? 800 : Math.max(20, remaining / 10))
    await this.until('go movetime ' + Math.floor(budget), line => line.startsWith('bestmove '), budget + 2000)
    this.onLine = undefined
    if (!task.valid() || !best || best === '(none)' || best === '0000') return
    const options = [...candidates.values()].sort((a, b) => b.score - a.score)
    // Low Elo is an application strength target, not Stockfish's calibrated UCI_Elo scale.
    // Pick among evaluated alternatives; wider score loss at low ratings, narrow at high ratings.
    const opening = history.length < 10
    const tolerance = elo < 1320 ? 70 + (1320 - elo) * 0.7 : opening ? Math.max(30, (3000 - elo) / 16) : 0
    const choices = options.filter(option => option.score >= options[0].score - tolerance)
    if (choices.length > 1 && (opening || elo < 1320)) {
      const weights = choices.map((_, index) => Math.max(1, choices.length - index))
      let pick = randomInt(weights.reduce((sum, weight) => sum + weight, 0))
      for (let i = 0; i < choices.length; i++) {
        pick -= weights[i]
        if (pick < 0) { best = choices[i].move; break }
      }
    }
    const legal = chess.moves({ verbose: true }).some(move => move.from + move.to + (move.promotion ?? '') === best)
    if (!legal) throw new Error('Stockfish trả nước đi không hợp lệ.')
    return best
  }

  private async drain() {
    if (this.active || this.closed) return
    this.active = true
    try {
      while (this.queue.length && !this.closed) {
        const task = this.queue.shift()!
        if (!task.valid()) { task.resolve(undefined); continue }
        try { task.resolve(await this.search(task)) }
        catch {
          this.onLine = undefined
          this.process?.kill()
          this.process = undefined
          task.reject(new Error('Bot tạm thời không phản hồi.'))
        }
      }
    } finally { this.active = false }
  }

  close() {
    this.closed = true
    for (const task of this.queue.splice(0)) task.resolve(undefined)
    this.wait?.reject(new Error('Máy chủ đang dừng.'))
    this.send('quit')
    this.process?.kill()
    this.process = undefined
  }
}
