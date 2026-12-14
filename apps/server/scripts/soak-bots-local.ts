import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { CaroBotService } from '../src/infrastructure/bots/caro-bots.service.js'
import { StockfishService } from '../src/infrastructure/bots/stockfish.service.js'
import { XiangqiBots } from '../src/infrastructure/bots/xiangqi-bots.service.js'
import { botResourceBudget } from '../src/infrastructure/bots/bot-budget.js'
import { caroEngine } from '../src/game-engines/caro/caro.engine.js'
import { startChess } from '../src/game-engines/chess/chess.engine.js'
import { startXiangqi, xiangqiBotPosition } from '../src/game-engines/xiangqi/xiangqi.engine.js'
import { realtimeMetrics } from '../src/infrastructure/observability/realtime.metrics.js'

const cycles = Number(process.env.BOT_SOAK_CYCLES ?? 5)
if (!Number.isInteger(cycles) || cycles < 1 || cycles > 100) throw new Error('BOT_SOAK_CYCLES must be 1..100')
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const samples = []
realtimeMetrics.startProcessSampling(); realtimeMetrics.reset()
for (let cycle = 0; cycle < cycles; cycle++) {
  const caro = new CaroBotService(), chess = new StockfishService(), xiangqi = new XiangqiBots()
  const players = { r: { socketId: 'r', nickname: 'Red' }, b: { socketId: 'b', nickname: 'Black' } }
  const caroState = caroEngine.onStart({ X: { socketId: 'x', nickname: 'X' }, O: { socketId: 'o', nickname: 'O' } })
  const chessState = startChess({ w: { socketId: 'w', nickname: 'White' }, b: { socketId: 'b', nickname: 'Black' } }, 600, 0, 0)
  const open = startXiangqi(players, 'OPEN'), hidden = startXiangqi(players, 'HIDDEN')
  const start = performance.now()
  try {
    const jobs: Promise<unknown>[] = Array.from({ length: 16 }, () => caro.choose(caroState, 'hard'))
    if (chess.available) jobs.push(...Array.from({ length: 4 }, () => chess.choose(chessState, 1500)))
    if (xiangqi.available('OPEN')) jobs.push(...Array.from({ length: 2 }, () => xiangqi.choose(open.state, xiangqiBotPosition(open.state, open.vault), 1500, () => true)))
    if (xiangqi.available('HIDDEN')) jobs.push(...Array.from({ length: 2 }, () => xiangqi.choose(hidden.state, xiangqiBotPosition(hidden.state, hidden.vault), 1500, () => true)))
    const results = await Promise.allSettled(jobs)
    const failed = results.filter(result => result.status === 'rejected').length
    if (failed) throw new Error(`${failed} bot jobs failed in soak cycle`)
    samples.push({ cycle, durationMs: performance.now() - start, beforeClose: { budget: botResourceBudget.stats, caro: caro.stats, stockfish: chess.stats, xiangqi: xiangqi.stats }, rssBytes: process.memoryUsage().rss })
  } finally { await Promise.all([caro.close(), chess.close(), xiangqi.close()]) }
  await pause(50)
  if (botResourceBudget.stats.active !== 0) throw new Error('Worker/process resources leaked after close')
  for (const pool of [caro.stats, chess.stats, ...Object.values(xiangqi.stats)])
    if (pool.active || pool.queued || pool.workers) throw new Error('Bot queue/process resources leaked after close')
  Object.assign(samples[samples.length - 1], { afterCloseBudget: botResourceBudget.stats, afterClosePools: { caro: caro.stats, stockfish: chess.stats, xiangqi: xiangqi.stats } })
}
const report = { createdAt: new Date().toISOString(), cycles, isolated: 'No HTTP, database or Redis is used. Only installed local engine binaries and Caro workers.', samples, metrics: realtimeMetrics.snapshot() }
realtimeMetrics.stopProcessSampling()
const output = fileURLToPath(new URL('../../../.cache/realtime-load/', import.meta.url)); mkdirSync(output, { recursive: true })
const path = output + 'bot-soak-' + new Date().toISOString().replaceAll(':', '-') + '.json'
writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ path, cycles, finalBudget: botResourceBudget.stats, samples }, null, 2))
