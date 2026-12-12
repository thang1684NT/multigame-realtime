import { existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { XiangqiState, XiangqiVariant } from '@multigame/contracts/xiangqi'
import { UciProcess } from './uci.process.js'

export function xiangqiEnginePath(variant: XiangqiVariant) {
  const name = variant === 'OPEN' ? 'pikafish' : 'abjchess'
  return process.env[variant === 'OPEN' ? 'PIKAFISH_PATH' : 'ABJCHESS_PATH'] ||
    fileURLToPath(new URL(`../../../.cache/${name}/${name}${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url))
}

export function xiangqiStrength(elo: number) {
  const level = Math.max(0, Math.min(10, Math.round((elo - 500) / 250)))
  return {
    movetime: [60, 80, 100, 140, 220, 300, 450, 600, 800, 1000, 1200][level],
    multipv: level < 4 ? 8 : level < 8 ? 4 : 2,
    blunder: [55, 40, 28, 18, 10, 6, 3, 2, 1, 0, 0][level],
    tolerance: Math.max(0, 600 - level * 70)
  }
}

export class XiangqiBots {
  private readonly engines: Record<XiangqiVariant, UciProcess[]>
  private next = { OPEN: 0, HIDDEN: 0 }
  constructor(paths = { OPEN: xiangqiEnginePath('OPEN'), HIDDEN: xiangqiEnginePath('HIDDEN') }) {
    this.engines = { OPEN: [new UciProcess(paths.OPEN), new UciProcess(paths.OPEN)],
      HIDDEN: [new UciProcess(paths.HIDDEN), new UciProcess(paths.HIDDEN)] }
  }
  available(variant: XiangqiVariant) { return existsSync(this.engines[variant][0].executable) }
  async choose(state: XiangqiState, position: { fen: string; legal: string[] }, elo: number, valid: () => boolean) {
    if (!this.available(state.variant)) throw new Error('Engine cờ tướng chưa được cài.')
    if (!position.legal.length || !valid()) return
    if (!/^[a-zA-Z0-9/ -]+$/.test(position.fen)) throw new Error('Thế cờ engine không hợp lệ.')
    const strength = xiangqiStrength(elo)
    if (randomInt(100) < strength.blunder) return position.legal[randomInt(position.legal.length)]
    const engine = this.engines[state.variant][this.next[state.variant]++ % 2]
    return engine.run(async uci => {
      if (!valid()) return
      uci.send('ucinewgame')
      if (state.variant === 'HIDDEN') {
        const net = process.env.ABJCHESS_EVAL_FILE || join(fileURLToPath(new URL('../../../.cache/abjchess/', import.meta.url)), 'eval.nnue')
        uci.option('EvalFile', net)
        uci.option('ChaseRule', 'none')
      }
      uci.option('MultiPV', String(strength.multipv))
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
      const eligible = choices.filter(candidate => candidate.score >= choices[0].score - strength.tolerance)
      if (eligible.length > 1) best = eligible[randomInt(eligible.length)].move
      if (!best || !position.legal.includes(best)) throw new Error('Engine trả nước đi không hợp lệ.')
      return best
    })
  }
  close() { for (const engines of Object.values(this.engines)) for (const engine of engines) engine.close() }
}
