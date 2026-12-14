import { afterAll, describe, expect, it } from 'vitest'
import { XiangqiBots, pickByWinRateLoss, winRateFromScore, xiangqiStrength } from '../infrastructure/bots/xiangqi-bots.service.js'
import { moveXiangqi, startXiangqi, xiangqiBotPosition } from '../game-engines/xiangqi/xiangqi.engine.js'

const engines = new XiangqiBots()
const players = { r: { socketId: 'red', nickname: 'Đỏ' }, b: { socketId: 'black', nickname: 'Đen' } }
afterAll(() => engines.close())

describe('Xiangqi bot strength scaling', () => {
  it('maps Elo to monotonically stronger settings with a shrinking win-rate-loss temperature', () => {
    const low = xiangqiStrength(500), mid = xiangqiStrength(1750), high = xiangqiStrength(3000)
    expect(low.level).toBe(0); expect(high.level).toBe(10)
    expect(low.movetime).toBeLessThan(mid.movetime); expect(mid.movetime).toBeLessThan(high.movetime)
    expect(low.temperature).toBeGreaterThan(mid.temperature); expect(mid.temperature).toBeGreaterThan(high.temperature)
    expect(xiangqiStrength(100).level).toBe(0); expect(xiangqiStrength(9999).level).toBe(10)
  })
  it('converts centipawn scores to a monotonic win rate capped at mate scores', () => {
    expect(winRateFromScore(0)).toBeCloseTo(50, 5)
    expect(winRateFromScore(300)).toBeGreaterThan(winRateFromScore(100))
    expect(winRateFromScore(100000)).toBeGreaterThan(99)
    expect(winRateFromScore(-100000)).toBeLessThan(1)
  })
  it('picks the best move at low temperature and accepts win-rate loss at high temperature', () => {
    const scores = [100, 40, -50, -300]
    // Cold temperature: even a near-max draw keeps the best move.
    expect(pickByWinRateLoss(scores, 0.35, () => 0.999)).toBe(0)
    // Hot temperature: the same scores spread across candidates by win-rate loss.
    expect(pickByWinRateLoss(scores, 16, () => 0)).toBe(0)
    const spread = new Set(Array.from({ length: 200 }, (_, i) => pickByWinRateLoss(scores, 16, () => i / 200)))
    expect(spread.size).toBeGreaterThan(1)
    // Distribution shifts toward worse moves as the draw grows, never past the candidate list.
    expect(pickByWinRateLoss(scores, 16, () => 0.999)).toBeGreaterThan(0)
    expect(pickByWinRateLoss([100], 16, () => 0.999)).toBe(0)
  })
})

describe('Official xiangqi engines', () => {
  for (const variant of ['OPEN', 'HIDDEN'] as const) {
    it(`${variant} reads application FEN and plays legal moves, including a hidden capture pool`, async () => {
      expect(engines.available(variant)).toBe(true)
      const { state, vault } = startXiangqi(players, variant)
      if (variant === 'HIDDEN') {
        moveXiangqi(state, vault, 'red', 'b2', 'b9')
        expect(state.captures[0]).toMatchObject({ revealed: false, identity: null })
      }
      for (let ply = 0; ply < 4; ply++) {
        const position = xiangqiBotPosition(state, vault)
        const chosen = await engines.choose(state, position, 3000, () => true)
        expect(position.legal).toContain(chosen)
        expect(moveXiangqi(state, vault, state.players[state.turn].socketId, chosen!.slice(0, 2), chosen!.slice(2))).toBe(true)
      }
      expect(await engines.choose(state, xiangqiBotPosition(state, vault), 3000, () => false)).toBeUndefined()
    }, 30000)
  }
  it('OPEN at Elo 500 varies its opening choice across repeated searches but stays legal', async () => {
    const { state, vault } = startXiangqi(players, 'OPEN')
    const position = xiangqiBotPosition(state, vault)
    const moves = new Set<string>()
    for (let attempt = 0; attempt < 24; attempt++) {
      const chosen = await engines.choose(state, position, 500, () => true)
      expect(position.legal).toContain(chosen)
      moves.add(chosen!)
    }
    expect(moves.size).toBeGreaterThan(1)
  }, 60000)
})
