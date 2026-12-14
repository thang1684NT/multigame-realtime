import { describe, expect, it } from 'vitest'
import { BoundedPool } from '../infrastructure/bots/bounded-pool.js'
import { BotResourceBudget } from '../infrastructure/bots/bot-budget.js'
import { CaroBotService } from '../infrastructure/bots/caro-bots.service.js'
import { caroEngine } from '../game-engines/caro/caro.engine.js'
import { EnginePool } from '../infrastructure/bots/engine-pool.js'
import { UciProcess } from '../infrastructure/bots/uci.process.js'
import { fileURLToPath } from 'node:url'
import { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import { chessPosition, startChess } from '../game-engines/chess/chess.engine.js'
import { startXiangqi, xiangqiBotPosition } from '../game-engines/xiangqi/xiangqi.engine.js'

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
describe('bounded free-worker pools', () => {
  it('limits concurrency/queue, reuses workers and drains teardown', async () => {
    let running = 0, max = 0, created = 0, disposed = 0
    const pool = new BoundedPool({ concurrency: 2, maxQueue: 2, queueWaitMs: 1000, taskTimeoutMs: 1000, game: 'CARO', create: () => ++created, dispose: () => { disposed++ }, run: async (_worker, input: number) => { running++; max = Math.max(max, running); await pause(20); running--; return input } })
    const first = [1, 2, 3, 4].map(value => pool.submit(value))
    await expect(pool.submit(5)).rejects.toThrow('đầy')
    expect(await Promise.all(first)).toEqual([1, 2, 3, 4])
    expect(await pool.submit(6)).toBe(6)
    expect(max).toBe(2); expect(created).toBe(2)
    await pool.close(); expect(disposed).toBe(2)
    expect(pool.stats).toMatchObject({ active: 0, queued: 0, workers: 0, closed: true })
  })
  it('times out queued/search work, cancels stale active results and recovers workers', async () => {
    let valid = true, resets = 0
    const pool = new BoundedPool({ concurrency: 1, maxQueue: 2, queueWaitMs: 25, taskTimeoutMs: 100, game: 'CARO', create: () => ({}), dispose: () => { resets++ }, run: async (_worker, input: number) => { await pause(input); return input } })
    const active = pool.submit(80, () => valid)
    const queued = pool.submit(10)
    const assertion = expect(queued).rejects.toThrow('queue wait')
    await assertion
    valid = false
    expect(await active).toBeUndefined()
    expect(await pool.submit(1)).toBe(1)
    const timeout = pool.submit(200)
    await expect(timeout).rejects.toThrow('search timed out')
    await pool.close(); expect(resets).toBeGreaterThanOrEqual(2)
    expect(pool.stats).toMatchObject({ active: 0, queued: 0, workers: 0 })
  })
  it('retries errors at most once and closes pending work without rejection leaks', async () => {
    let attempts = 0
    const pool = new BoundedPool({ concurrency: 1, maxQueue: 2, queueWaitMs: 100, taskTimeoutMs: 200, retries: 1, game: 'CARO', create: () => ({}), dispose: () => {}, run: async (_worker, input: number) => { if (input === 1 && attempts++ === 0) throw new Error('once'); await pause(input); return input } })
    expect(await pool.submit(1)).toBe(1)
    expect(attempts).toBe(2)
    const a = pool.submit(100), b = pool.submit(100)
    await pool.close(); expect(await a).toBeUndefined(); expect(await b).toBeUndefined()
    await expect(pool.submit(1)).rejects.toThrow('closed')
  })
  it('shares a hard process/thread resource cap', () => {
    const budget = new BotResourceBudget(2), a = budget.acquire(), b = budget.acquire()
    expect(() => budget.acquire()).toThrow('budget')
    a(); a(); const c = budget.acquire(); b(); c()
    expect(budget.stats).toEqual({ active: 0, peak: 2, limit: 2 })
  })
})
describe('Caro worker_threads integration', () => {
  for (const fixture of ['hung-bot-worker', 'failed-bot-worker']) it(`resets ${fixture} and releases its budget on failure`, async () => {
    const budget = new BotResourceBudget(1), service = new CaroBotService({ concurrency: 1, budget, taskTimeoutMs: 80, workerUrl: new URL(`./fixtures/${fixture}.mjs`, import.meta.url) })
    const state = caroEngine.onStart({ X: { socketId: 'x', nickname: 'X' }, O: { socketId: 'o', nickname: 'O' } })
    try { await expect(service.choose(state)).rejects.toThrow(/timed out|failed/) }
    finally { await service.close() }
    expect(budget.stats.active).toBe(0)
    expect(service.stats.workers).toBe(0)
  })
  it('searches concurrently, keeps input unchanged and releases all worker resources', async () => {
    const budget = new BotResourceBudget(2), service = new CaroBotService({ concurrency: 2, budget })
    const state = caroEngine.onStart({ X: { socketId: 'x', nickname: 'X' }, O: { socketId: 'o', nickname: 'O' } }), before = structuredClone(state)
    try {
      const moves = await Promise.all(Array.from({ length: 8 }, () => service.choose(state, 'hard')))
      for (const move of moves) expect(move).toMatchObject({ row: 7, col: 7 })
      expect(state).toEqual(before)
      expect(service.stats).toMatchObject({ workers: 2, active: 0, queued: 0, peakActive: 2 })
      expect(await service.choose(state, 'easy', () => false)).toBeUndefined()
    } finally { await service.close() }
    expect(service.stats).toMatchObject({ workers: 0, active: 0, queued: 0 })
    expect(budget.stats.active).toBe(0)
  }, 20000)
})
describe('local UCI fault isolation', () => {
  for (const mode of ['exit', 'hang']) it(`terminates/reset engine ${mode} without affecting another pool`, async () => {
    const budget = new BotResourceBudget(2)
    const createPool = (variant: string) => new EnginePool({ concurrency: 1, maxQueue: 2, queueWaitMs: 500, taskTimeoutMs: 1000, game: 'CHESS', budget, create: () => new UciProcess(process.execPath, [fileURLToPath(new URL('./fixtures/uci-fault.mjs', import.meta.url)), variant]), close: engine => engine.close(), run: async engine => engine.run(async uci => { let best = ''; await uci.until('go movetime 10', line => line.startsWith('bestmove'), 200, line => { if (line.startsWith('bestmove')) best = line.split(' ')[1] }); return best }) })
    const failed = createPool(mode), healthy = createPool('legal')
    try {
      const assertion = expect(failed.run({})).rejects.toThrow()
      expect(await healthy.run({})).toBe('e2e4')
      await assertion
      expect(await healthy.run({})).toBe('e2e4')
    } finally { await Promise.all([failed.close(), healthy.close()]) }
    expect(budget.stats.active).toBe(0)
  })
})

describe('application engine pool integration', () => {
  it('uses simultaneous Stockfish/Pikafish/AB processes within one budget and drains all slots', async () => {
    const budget = new BotResourceBudget(4)
    const chess = new StockfishService(undefined, { concurrency: 2, budget })
    const xiangqi = new XiangqiBots(undefined, { concurrency: 1, hiddenConcurrency: 1, budget })
    const state = startChess({ w: { socketId: 'w', nickname: 'W' }, b: { socketId: 'b', nickname: 'B' } }, 600, 0, 0)
    const players = { r: { socketId: 'r', nickname: 'R' }, b: { socketId: 'b', nickname: 'B' } }
    const open = startXiangqi(players, 'OPEN'), hidden = startXiangqi(players, 'HIDDEN')
    const before = structuredClone([state, open.state, hidden.state])
    try {
      const [a, b, red, up] = await Promise.all([chess.choose(state, 3000), chess.choose(state, 3000),
        xiangqi.choose(open.state, xiangqiBotPosition(open.state, open.vault), 3000),
        xiangqi.choose(hidden.state, xiangqiBotPosition(hidden.state, hidden.vault), 3000)])
      for (const move of [a, b]) expect(chessPosition(state).moves({ verbose: true }).map(move => move.from + move.to + (move.promotion ?? ''))).toContain(move)
      expect(xiangqiBotPosition(open.state, open.vault).legal).toContain(red)
      expect(xiangqiBotPosition(hidden.state, hidden.vault).legal).toContain(up)
      expect(chess.stats).toMatchObject({ workers: 2, peakActive: 2, active: 0, queued: 0 })
      expect(xiangqi.stats.OPEN.workers).toBe(1); expect(xiangqi.stats.HIDDEN.workers).toBe(1)
      expect(budget.stats).toMatchObject({ active: 4, peak: 4, limit: 4 })
      expect([state, open.state, hidden.state]).toEqual(before)
    } finally { await Promise.all([chess.close(), xiangqi.close()]) }
    expect(budget.stats.active).toBe(0)
    for (const pool of [chess.stats, ...Object.values(xiangqi.stats)]) expect(pool).toMatchObject({ active: 0, queued: 0, workers: 0, closed: true })
  }, 20000)

  it('cancels an active stale search, replaces its process and rejects expired clock jobs', async () => {
    const budget = new BotResourceBudget(1), chess = new StockfishService(undefined, { concurrency: 1, budget })
    const state = startChess({ w: { socketId: 'w', nickname: 'W' }, b: { socketId: 'b', nickname: 'B' } }, 600, 0, 0)
    let valid = true
    try {
      const pending = chess.choose(state, 3000, () => valid)
      await pause(50); valid = false
      expect(await pending).toBeUndefined()
      expect(chess.stats.cancelled).toBe(1)
      expect(await chess.choose(state, 1500)).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
      expect(await chess.choose({ ...state, turnDeadlineAt: Date.now() - 1 }, 1500)).toBeUndefined()
      expect(chess.stats.resets).toBeGreaterThanOrEqual(1)
    } finally { await chess.close() }
    expect(budget.stats.active).toBe(0)
  }, 10000)
})
