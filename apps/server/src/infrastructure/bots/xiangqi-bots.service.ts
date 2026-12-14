import { existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { XiangqiState, XiangqiVariant } from '@multigame/contracts/xiangqi'
import { UciProcess } from './uci.process.js'
import { EnginePool } from './engine-pool.js'
import { botPoolConfig } from './bot-budget.js'
import type { EnginePoolSettings } from './stockfish.service.js'

type SearchInput = { state: XiangqiState; position: { fen: string; legal: string[] }; elo: number; valid: () => boolean }

export function xiangqiEnginePath(variant: XiangqiVariant) {
  const name = variant === 'OPEN' ? 'pikafish' : 'abjchess'
  return process.env[variant === 'OPEN' ? 'PIKAFISH_PATH' : 'ABJCHESS_PATH'] ||
    fileURLToPath(new URL(`../../../.cache/${name}/${name}${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url))
}

export function xiangqiStrength(elo: number) {
  const level = Math.max(0, Math.min(10, Math.round((elo - 500) / 250)))
  return {
    level,
    movetime: [60, 80, 100, 140, 220, 300, 450, 600, 800, 1000, 1200][level],
    multipv: level < 4 ? 8 : level < 8 ? 4 : 2,
    // Temperature (win-rate percentage points) for softmax candidate selection:
    // high Elo => almost always the engine's best move, low Elo => regularly a move
    // that gives up several points of win rate, like a human of that level.
    temperature: [16, 12, 9, 7, 5.2, 3.8, 2.7, 1.9, 1.3, 0.8, 0.35][level],
    // Fallback only when the engine advertises no MultiPV (single candidate):
    // a small chance of a random legal move at the lowest levels.
    blindChance: [20, 12, 6, 0, 0, 0, 0, 0, 0, 0, 0][level]
  }
}

/** Centipawn score -> expected score percentage (0-100), logistic scale as used by Stockfish WDL. */
export function winRateFromScore(score: number): number {
  const cp = Math.max(-1500, Math.min(1500, score))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/**
 * Picks among MultiPV candidates with probability decaying by win-rate loss.
 * Returns the candidate index; the best move (index 0 after sorting) dominates at high Elo.
 */
export function pickByWinRateLoss(sortedScores: number[], temperature: number, random: () => number): number {
  if (sortedScores.length <= 1 || temperature <= 0) return 0
  const bestWin = winRateFromScore(sortedScores[0])
  const weights = sortedScores.map(score => Math.exp(-Math.max(0, bestWin - winRateFromScore(score)) / temperature))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let draw = random() * total
  for (let index = 0; index < weights.length; index++) {
    draw -= weights[index]
    if (draw <= 0) return index
  }
  return weights.length - 1
}

export class XiangqiBots {
  private readonly engines: Record<XiangqiVariant, EnginePool<UciProcess, SearchInput, string>>
  private closed = false
  constructor(private readonly paths = { OPEN: xiangqiEnginePath('OPEN'), HIDDEN: xiangqiEnginePath('HIDDEN') }, options: EnginePoolSettings & { hiddenConcurrency?: number } = {}) {
    const config = botPoolConfig()
    const pool = (variant: XiangqiVariant) => new EnginePool<UciProcess, SearchInput, string>({
      concurrency: variant === 'OPEN' ? options.concurrency ?? config.pikafish : options.hiddenConcurrency ?? config.abjchess,
      maxQueue: options.maxQueue ?? config.queue, queueWaitMs: options.queueWaitMs ?? config.queueWaitMs,
      taskTimeoutMs: options.taskTimeoutMs ?? config.taskTimeoutMs, game: 'XIANGQI', budget: options.budget,
      create: () => new UciProcess(paths[variant]), close: engine => engine.close(),
      run: (engine, input) => this.search(engine, input)
    })
    this.engines = { OPEN: pool('OPEN'), HIDDEN: pool('HIDDEN') }
  }
  available(variant: XiangqiVariant) { return !this.closed && existsSync(this.paths[variant]) }
  get stats() { return { OPEN: this.engines.OPEN.stats, HIDDEN: this.engines.HIDDEN.stats } }
  async choose(state: XiangqiState, position: { fen: string; legal: string[] }, elo: number, valid: () => boolean = () => true) {
    if (!this.available(state.variant)) throw new Error('Engine cờ tướng chưa được cài.')
    if (!position.legal.length || !valid()) return
    if (!/^[a-zA-Z0-9/ -]+$/.test(position.fen)) throw new Error('Thế cờ engine không hợp lệ.')
    const deadlineAt = Math.min(state.turnDeadlineAt ?? Infinity, state.remaining[state.turn] < 0 ? Infinity : state.lastTick + state.remaining[state.turn])
    return this.engines[state.variant].run({ state: structuredClone(state), position: structuredClone(position), elo, valid }, valid, Number.isFinite(deadlineAt) ? deadlineAt : undefined)
  }
  private async search(engine: UciProcess, { state, position, elo, valid }: SearchInput) {
    if (!valid()) return
    const strength = xiangqiStrength(elo)
    return engine.run(async uci => {
      if (!valid()) return
      uci.send('ucinewgame')
      if (state.variant === 'HIDDEN') {
        const net = process.env.ABJCHESS_EVAL_FILE || join(fileURLToPath(new URL('../../../.cache/abjchess/', import.meta.url)), 'eval.nnue')
        uci.option('EvalFile', net)
        uci.option('ChaseRule', 'none')
      }
      // Native Elo limiting when the engine advertises it (Pikafish/Fairy-Stockfish builds):
      // the engine itself weakens play toward the target Elo. `option()` is a no-op otherwise,
      // and below the engines' Elo floor we fall back to win-rate-loss selection instead.
      const nativeElo = uci.options.has('UCI_LimitStrength') && uci.options.has('UCI_Elo') && elo >= 1280
      if (nativeElo) {
        uci.option('UCI_LimitStrength', 'true')
        uci.option('UCI_Elo', String(Math.max(1280, Math.min(3133, Math.round(elo)))))
        uci.option('MultiPV', '1')
      } else {
        uci.option('MultiPV', String(strength.multipv))
      }
      await uci.until('isready', line => line === 'readyok')
      if (!valid()) return
      uci.send('position fen ' + position.fen)
      const remaining = state.remaining[state.turn]
      const turnRemaining = (state.turnDeadlineAt ?? Infinity) - Date.now()
      const budget = Math.floor(Math.min(strength.movetime, remaining < 0 ? Infinity : remaining / 10, Math.max(1, turnRemaining - 100), 60000))
      if (budget < 1) return
      let best: string | undefined
      const candidates = new Map<number, { move: string; score: number }>()
      await uci.until('go movetime ' + budget, line => line.startsWith('bestmove '), budget + 3000, line => {
        if (line.startsWith('bestmove ')) best = line.split(/\s+/)[1]
        const pv = line.match(/\bpv ([a-i][0-9][a-i][0-9])\b/)
        const score = line.match(/\bscore (cp|mate) (-?\d+)/)
        const multipv = line.match(/\bmultipv (\d+)/)
        if (pv && score) candidates.set(Number(multipv?.[1] ?? 1), { move: pv[1], score: score[1] === 'mate' ? Math.sign(Number(score[2])) * 100000 : Number(score[2]) })
      })
      if (!valid()) return
      const choices = [...candidates.values()].filter(candidate => position.legal.includes(candidate.move)).sort((a, b) => b.score - a.score)
      if (!nativeElo) {
        if (choices.length > 1) {
          // Weaken play by expected win-rate loss, not by blind random moves.
          const picked = pickByWinRateLoss(choices.map(candidate => candidate.score), strength.temperature, () => randomInt(1_000_000) / 1_000_000)
          best = choices[picked].move
        } else if (strength.blindChance > 0 && randomInt(100) < strength.blindChance) {
          // Engine gave no alternatives (e.g. AB-JChess without MultiPV): only the
          // shortest searches at the lowest levels may still stumble onto a random move.
          return position.legal[randomInt(position.legal.length)]
        }
      }
      if (!best || !position.legal.includes(best)) throw new Error('Engine trả nước đi không hợp lệ.')
      return best
    })
  }
  close() { this.closed = true; return Promise.all(Object.values(this.engines).map(engine => engine.close())).then(() => {}) }
}
