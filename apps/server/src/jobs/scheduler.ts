import { realtimeMetrics } from '../infrastructure/observability/realtime.metrics.js'

export function boundedJob<T>(work: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false
    const done = (error?: Error, value?: T) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', aborted)
      if (error) reject(error)
      else resolve(value as T)
    }
    const aborted = () => done(new Error('Scheduler stopped.'))
    const timer = setTimeout(() => done(new Error('Scheduler I/O deadline exceeded.')), timeoutMs)
    timer.unref?.()
    signal?.addEventListener('abort', aborted, { once: true })
    if (signal?.aborted) aborted()
    work.then(value => done(undefined, value), error => done(error instanceof Error ? error : new Error('Scheduler job failed.')))
  })
}

/** Independent overlap guards: a slow job never holds another scheduler's timer. */
export function startScheduler(options: {
  name: string
  intervalMs: number
  timeoutMs?: number
  immediate?: boolean
  work: (signal: AbortSignal) => unknown | Promise<unknown>
}) {
  const controller = new AbortController()
  let active: Promise<void> | undefined
  let stopped = false
  const tick = () => {
    if (stopped || active) return active ?? Promise.resolve()
    const started = Promise.resolve().then(() => options.work(controller.signal))
    // Keep the underlying task in the guard even after its timeout; abort-aware jobs must
    // check their signal before applying a late I/O result.
    active = started.then(() => {}, () => {}).finally(() => { active = undefined })
    const observed = options.timeoutMs ? boundedJob(started, options.timeoutMs, controller.signal) : started
    void observed.catch(() => { if (!stopped) {
      realtimeMetrics.count('scheduler_error')
      console.error(`Scheduler ${options.name} failed or exceeded its deadline.`)
    } })
    return active
  }
  const timer = setInterval(() => { void tick() }, options.intervalMs)
  timer.unref?.()
  if (options.immediate) void tick()
  return {
    tick,
    async stop() {
      stopped = true
      clearInterval(timer)
      controller.abort()
      if (active) await boundedJob(active, Math.min(options.timeoutMs ?? 2000, 2000)).catch(() => undefined)
    }
  }
}
