import { describe, expect, it } from 'vitest'
import { CHESS_POOLS, chessRank } from '@multigame/contracts/chess'
import { eloChange } from '../../modules/games/services/chess-rating.service.js'
import { matchmakingWindow } from '../../modules/rooms/services/chess-matchmaking.service.js'
import { startChess, tickChess } from '../../game-engines/chess/chess.engine.js'

describe('Chess rank pools', () => {
  it('handles every tier boundary and keeps the elite tier open ended', () => {
    const cases = [[799, 'bronze'], [800, 'silver'], [999, 'silver'], [1000, 'gold'],
      [1200, 'platinum'], [1400, 'diamond'], [1600, 'master'], [1800, 'grandmaster'],
      [2199, 'grandmaster'], [2200, 'elite'], [4000, 'elite']] as const
    for (const [elo, key] of cases) expect(chessRank(elo).key).toBe(key)
  })
  it('uses a higher K during placements and scores draws by opponent rating', () => {
    expect(eloChange(800, 800, 1, 0)).toMatchObject({ k: 64, after: 832 })
    expect(eloChange(800, 800, 1, 10)).toMatchObject({ k: 32, after: 816 })
    expect(eloChange(800, 1200, 0.5, 10).after).toBeGreaterThan(800)
    expect(eloChange(1200, 800, 0.5, 10).after).toBeLessThan(1200)
    expect(eloChange(0, 0, 0, 0).after).toBe(0)
    expect(matchmakingWindow(0)).toBe(100)
    expect(matchmakingWindow(30000)).toBe(250)
  })
  it('uses only the preset clock in ranked games, without automatically skipping a turn', () => {
    const state = startChess({ w: { socketId: 'a', nickname: 'A' }, b: { socketId: 'b', nickname: 'B' } }, CHESS_POOLS.RAPID.seconds, 5, 0, 1000)
    tickChess(state, 61000)
    expect(state.turn).toBe('w')
    expect(state.moves).toEqual([])
    expect(state.remaining.w).toBe(540000)
    expect(state.turnDeadlineAt).toBeUndefined()
    tickChess(state, 601000)
    expect(state.winner).toBe('b')
    expect(state.reason).toBe('TIMEOUT')
  })
})
