import { performance } from 'node:perf_hooks'
import { realtimeMetrics } from '../observability/realtime.metrics.js'

type Task<I, O> = { input: I; valid: () => boolean; deadlineAt: number; queuedAt: number; resolve: (value: O | undefined) => void; reject: (error: Error) => void; settled: boolean; attempts: number; timer?: ReturnType<typeof setTimeout> }
type Slot<W, I, O> = { worker?: W; task?: Task<I, O>; disposing?: boolean }
export type PoolOptions<W, I, O> = { concurrency: number; maxQueue: number; queueWaitMs: number; taskTimeoutMs: number; game: string; create: () => W; run: (worker: W, input: I) => Promise<O | undefined>; dispose: (worker: W) => void | Promise<void>; retries?: number }

/** Free-worker dispatch avoids assigning a short job behind a busy engine. */
export class BoundedPool<W, I, O> {
  private slots: Array<Slot<W, I, O>>
  private queue: Array<Task<I, O>> = []
  private disposals = new Set<Promise<void>>()
  private closed = false
  private cancelTimer?: ReturnType<typeof setInterval>
  private counters = { submitted: 0, completed: 0, cancelled: 0, failed: 0, timedOut: 0, rejected: 0, resets: 0, peakActive: 0, peakQueued: 0 }
  constructor(private readonly options: PoolOptions<W, I, O>) {
    if (![options.concurrency, options.maxQueue, options.queueWaitMs, options.taskTimeoutMs].every(value => Number.isInteger(value) && value > 0)) throw new Error('Invalid bot pool configuration')
    this.slots = Array.from({ length: options.concurrency }, () => ({}))
  }
  submit(input: I, valid = () => true, deadlineAt = Date.now() + this.options.queueWaitMs + this.options.taskTimeoutMs): Promise<O | undefined> {
    if (this.closed) return Promise.reject(new Error('Bot pool closed'))
    if (!valid() || deadlineAt <= Date.now()) return Promise.resolve(undefined)
    if (this.queue.length >= this.options.maxQueue && this.slots.every(slot => slot.task || slot.disposing)) { this.counters.rejected++; return Promise.reject(new Error('Hàng đợi bot đã đầy.')) }
    this.counters.submitted++
    if (!this.cancelTimer) { this.cancelTimer = setInterval(() => this.pruneCancelled(), 25); this.cancelTimer.unref() }
    return new Promise((resolve, reject) => {
      const task: Task<I, O> = { input, valid, deadlineAt, queuedAt: performance.now(), resolve, reject, settled: false, attempts: 0 }
      this.waitTimer(task)
      this.queue.push(task); this.counters.peakQueued = Math.max(this.counters.peakQueued, this.queue.length); this.pump()
    })
  }
  private waitTimer(task: Task<I, O>) {
    task.timer = setTimeout(() => {
      const index = this.queue.indexOf(task)
      if (index >= 0) { this.queue.splice(index, 1); this.counters.timedOut++; this.finish(task, undefined, new Error('Bot queue wait timed out')) }
    }, Math.max(1, Math.min(this.options.queueWaitMs, task.deadlineAt - Date.now())))
  }
  private finish(task: Task<I, O>, value?: O, error?: Error) {
    if (task.settled) return
    task.settled = true; clearTimeout(task.timer)
    if (error) { this.counters.failed++; realtimeMetrics.count('bot_errors', 1, { game: this.options.game }); task.reject(error) }
    else { if (value === undefined) { this.counters.cancelled++; realtimeMetrics.count('bot_cancelled', 1, { game: this.options.game }) } else this.counters.completed++; task.resolve(value) }
  }
  private dispose(slot: Slot<W, I, O>) {
    const worker = slot.worker; slot.worker = undefined
    if (!worker) return
    slot.disposing = true
    this.counters.resets++
    const disposal = Promise.resolve().then(() => this.options.dispose(worker)).catch(() => {})
    this.disposals.add(disposal); void disposal.finally(() => { this.disposals.delete(disposal); slot.disposing = false; this.pump() })
  }
  private pruneCancelled() {
    for (let i = this.queue.length - 1; i >= 0; i--) if (!this.queue[i].valid()) { const [task] = this.queue.splice(i, 1); this.finish(task) }
    for (const slot of this.slots) if (slot.task && !slot.task.valid()) { const task = slot.task; slot.task = undefined; this.dispose(slot); this.finish(task) }
    this.pump()
  }
  private pump() {
    if (this.closed) return
    for (const slot of this.slots) {
      if (slot.task || slot.disposing) continue
      const task = this.queue.shift()
      if (!task) break
      if (!task.valid() || Date.now() >= task.deadlineAt) { this.finish(task); this.pump(); return }
      clearTimeout(task.timer); slot.task = task
      realtimeMetrics.observe('bot_queue', performance.now() - task.queuedAt, { game: this.options.game })
      this.counters.peakActive = Math.max(this.counters.peakActive, this.slots.filter(value => value.task).length)
      const endSearch = realtimeMetrics.time('bot_search', { game: this.options.game })
      task.timer = setTimeout(() => {
        if (slot.task !== task) return
        this.counters.timedOut++; slot.task = undefined; this.dispose(slot); this.finish(task, undefined, new Error('Bot search timed out')); this.pump()
      }, Math.max(1, Math.min(this.options.taskTimeoutMs, task.deadlineAt - Date.now())))
      void (async () => {
        try {
          slot.worker ??= this.options.create()
          const value = await this.options.run(slot.worker, task.input)
          if (slot.task === task) this.finish(task, task.valid() && Date.now() < task.deadlineAt ? value : undefined)
        } catch (error) {
          if (slot.task !== task) return
          this.dispose(slot)
          if (task.attempts++ < (this.options.retries ?? 0) && task.valid() && Date.now() < task.deadlineAt && !this.closed) {
            clearTimeout(task.timer); task.queuedAt = performance.now(); this.waitTimer(task); this.queue.unshift(task)
          } else this.finish(task, undefined, error instanceof Error ? error : new Error('Bot failed'))
        } finally {
          endSearch()
          if (slot.task === task) slot.task = undefined
          this.pump()
        }
      })()
    }
    if (!this.queue.length && this.slots.every(slot => !slot.task) && this.cancelTimer) { clearInterval(this.cancelTimer); this.cancelTimer = undefined }
  }
  get stats() { return { ...this.counters, active: this.slots.filter(slot => slot.task).length, queued: this.queue.length, workers: this.slots.filter(slot => slot.worker).length, closed: this.closed } }
  async close() {
    this.closed = true
    if (this.cancelTimer) clearInterval(this.cancelTimer)
    this.cancelTimer = undefined
    for (const task of this.queue.splice(0)) this.finish(task)
    for (const slot of this.slots) { if (slot.task) this.finish(slot.task); slot.task = undefined; this.dispose(slot) }
    await Promise.all([...this.disposals])
  }
}
