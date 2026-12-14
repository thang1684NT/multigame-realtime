import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomInt } from 'node:crypto'
import { chessPosition, type ChessState } from '../../game-engines/chess/chess.engine.js'
import { EnginePool } from './engine-pool.js'
import { UciProcess } from './uci.process.js'
import { botPoolConfig, type BotResourceBudget } from './bot-budget.js'

type Candidate = { move: string; score: number }
type Task = { state: ChessState; elo: number; valid: () => boolean }
export type EnginePoolSettings = { concurrency?: number; maxQueue?: number; queueWaitMs?: number; taskTimeoutMs?: number; budget?: BotResourceBudget }

export function stockfishPath() {
  const local = fileURLToPath(new URL('../../../.cache/stockfish/', import.meta.url))
  const executable = process.platform === 'win32' ? 'stockfish.exe' : 'stockfish'
  return process.env.STOCKFISH_PATH || local + executable
}

/** A bounded pool of reused UCI processes, each running exactly one search at a time. */
export class StockfishService {
  private readonly pool: EnginePool<UciProcess, Task, string>
  private closed = false
  constructor(readonly executable = stockfishPath(), options: EnginePoolSettings = {}) {
    const config = botPoolConfig()
    this.pool = new EnginePool({ concurrency: options.concurrency ?? config.stockfish, maxQueue: options.maxQueue ?? config.queue,
      queueWaitMs: options.queueWaitMs ?? config.queueWaitMs, taskTimeoutMs: options.taskTimeoutMs ?? config.taskTimeoutMs,
      game: 'CHESS', budget: options.budget, create: () => new UciProcess(executable), close: engine => engine.close(),
      run: (engine, input) => engine.run(uci => this.search(uci, input)) })
  }
  get available() { return !this.closed && existsSync(this.executable) }
  get stats() { return this.pool.stats }
  choose(state: ChessState, elo: number, valid: () => boolean = () => true): Promise<string | undefined> {
    if (!this.available) return Promise.reject(new Error('Stockfish chưa được cài trên máy chủ.'))
    const deadlineAt = Math.min(state.turnDeadlineAt ?? Infinity, state.remaining[state.turn] < 0 ? Infinity : state.lastTick + state.remaining[state.turn])
    return this.pool.run({ state: structuredClone(state), elo, valid }, valid, Number.isFinite(deadlineAt) ? deadlineAt : undefined)
  }
  private async search(uci: UciProcess, task: Task) {
    if (!task.valid()) return
    const chess = chessPosition(task.state)
    if (chess.isGameOver()) return
    const elo = Math.max(500, Math.min(3000, task.elo))
    const candidates = new Map<number, Candidate>()
    let best: string | undefined
    uci.send('ucinewgame')
    uci.option('UCI_LimitStrength', 'false')
    uci.option('Skill Level', String(Math.round((elo - 500) / 125)))
    uci.option('MultiPV', String(elo < 1320 ? 8 : 4))
    await uci.until('isready', line => line === 'readyok')
    if (!task.valid()) return
    // Full legal history preserves repetition information; skipped turns use the authoritative FEN.
    const history = chess.history({ verbose: true })
    const initialFen = task.state.pgn.match(/^\[FEN "([^"]+)"\]/m)?.[1]
    const useCurrent = !history.length || task.state.moves.includes('--')
    uci.send('position ' + (useCurrent ? 'fen ' + chess.fen() : initialFen ? 'fen ' + initialFen : 'startpos') +
      (!useCurrent && history.length ? ' moves ' + history.map(move => move.from + move.to + (move.promotion ?? '')).join(' ') : ''))
    const remaining = task.state.remaining[task.state.turn]
    const clockRemaining = remaining < 0 ? Infinity : task.state.lastTick + remaining - Date.now()
    const turnRemaining = (task.state.turnDeadlineAt ?? Infinity) - Date.now()
    const budget = Math.floor(Math.min(Math.round(150 + (elo - 500) * .26), remaining < 0 ? 800 : Math.max(20, clockRemaining / 10), turnRemaining - 30))
    if (budget < 1) return
    await uci.until('go movetime ' + budget, line => line.startsWith('bestmove '), budget + 2000, line => {
      if (line.startsWith('bestmove ')) best = line.split(' ')[1]
      const info = line.match(/multipv (\d+) score (cp|mate) (-?\d+).* pv ([a-h][1-8][a-h][1-8][qrbn]?)/)
      if (info) candidates.set(Number(info[1]), { move: info[4], score: info[2] === 'mate' ? Math.sign(Number(info[3])) * 100000 : Number(info[3]) })
    })
    if (!task.valid() || !best || best === '(none)' || best === '0000') return
    const options = [...candidates.values()].sort((a, b) => b.score - a.score)
    const opening = history.length < 10
    const tolerance = elo < 1320 ? 70 + (1320 - elo) * .7 : opening ? Math.max(30, (3000 - elo) / 16) : 0
    const choices = options.filter(option => option.score >= options[0].score - tolerance)
    if (choices.length > 1 && (opening || elo < 1320)) {
      const weights = choices.map((_, index) => Math.max(1, choices.length - index))
      let pick = randomInt(weights.reduce((sum, weight) => sum + weight, 0))
      for (let i = 0; i < choices.length; i++) { pick -= weights[i]; if (pick < 0) { best = choices[i].move; break } }
    }
    if (!chess.moves({ verbose: true }).some(move => move.from + move.to + (move.promotion ?? '') === best)) throw new Error('Stockfish trả nước đi không hợp lệ.')
    return best
  }
  close() { this.closed = true; return this.pool.close() }
}
