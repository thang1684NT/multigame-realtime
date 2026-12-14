import { Worker } from 'node:worker_threads'
import { existsSync } from 'node:fs'
import type { CaroGameState } from '../../game-engines/caro/caro.engine.js'
import { BotResourceBudget, botResourceBudget, botPoolConfig } from './bot-budget.js'
import { BoundedPool } from './bounded-pool.js'

type Move = { row: number; col: number; score: number }
type Input = { state: CaroGameState; difficulty: string }
type ComputeWorker = { worker: Worker; release: () => void }
export class CaroBotService {
  private readonly pool: BoundedPool<ComputeWorker, Input, Move>
  constructor(options: { concurrency?: number; maxQueue?: number; queueWaitMs?: number; taskTimeoutMs?: number; budget?: BotResourceBudget; workerUrl?: URL } = {}) {
    const config = botPoolConfig(), budget = options.budget ?? botResourceBudget
    this.pool = new BoundedPool({ concurrency: options.concurrency ?? config.caro, maxQueue: options.maxQueue ?? config.queue, queueWaitMs: options.queueWaitMs ?? config.queueWaitMs, taskTimeoutMs: options.taskTimeoutMs ?? config.taskTimeoutMs, game: 'CARO', retries: 1,
      create: () => {
        const release = budget.acquire()
        try {
          const compiled = new URL('./caro.worker.js', import.meta.url), source = new URL('./caro.worker.ts', import.meta.url)
          const workerUrl = options.workerUrl ?? (existsSync(compiled) ? compiled : source)
          // Native module worker bootstraps tsx only in source development mode.
          const worker = workerUrl.pathname.endsWith('.ts')
            ? new Worker(new URL('data:text/javascript,' + encodeURIComponent(`const { register } = await import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}); register(); await import(${JSON.stringify(workerUrl.href)});`)), { execArgv: [] })
            : new Worker(workerUrl, { execArgv: [] })
          worker.on('error', () => {})
          return { worker, release }
        } catch (error) { release(); throw error }
      },
      run: ({ worker }, input) => new Promise<Move | undefined>((resolve, reject) => {
        const cleanup = () => { worker.off('message', message); worker.off('error', failed); worker.off('exit', exited) }
        const failed = () => { cleanup(); reject(new Error('Caro worker failed')) }
        const exited = () => { cleanup(); reject(new Error('Caro worker exited')) }
        const message = (value: { result?: Move; error?: string }) => { cleanup(); if (value.error) reject(new Error(value.error)); else resolve(value.result) }
        worker.once('message', message); worker.once('error', failed); worker.once('exit', exited)
        worker.postMessage(input)
      }),
      dispose: async ({ worker, release }) => { try { await worker.terminate() } finally { release() } }
    })
  }
  choose(state: CaroGameState, difficulty = 'easy', valid = () => true) {
    const deadlineAt = Math.min(state.turnDeadlineAt ?? Infinity, state.clock ? state.clock.lastTick + state.clock.remaining[state.currentTurn] : Infinity)
    return this.pool.submit({ state: structuredClone(state), difficulty }, valid, Number.isFinite(deadlineAt) ? deadlineAt : undefined)
  }
  get stats() { return this.pool.stats }
  close() { return this.pool.close() }
}
