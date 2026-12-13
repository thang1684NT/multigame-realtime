import { BoundedPool } from './bounded-pool.js'
import { type BotResourceBudget, botResourceBudget } from './bot-budget.js'

/** Each slot owns exactly one serialized UCI process; dispatch is pool-wide FIFO. */
export class EnginePool<W, I, O> {
  private readonly pool: BoundedPool<{ engine: W; release: () => void }, I, O>
  constructor(options: { concurrency: number; maxQueue: number; queueWaitMs: number; taskTimeoutMs: number; game: string; create: () => W; run: (engine: W, input: I) => Promise<O | undefined>; close: (engine: W) => void | Promise<void>; budget?: BotResourceBudget }) {
    const budget = options.budget ?? botResourceBudget
    this.pool = new BoundedPool({ ...options, retries: 1,
      create: () => { const release = budget.acquire(); try { return { engine: options.create(), release } } catch (error) { release(); throw error } },
      run: ({ engine }, input) => options.run(engine, input),
      dispose: async ({ engine, release }) => { try { await options.close(engine) } finally { release() } }
    })
  }
  run(input: I, valid = () => true, deadlineAt?: number) { return this.pool.submit(input, valid, deadlineAt) }
  get stats() { return this.pool.stats }
  close() { return this.pool.close() }
}
