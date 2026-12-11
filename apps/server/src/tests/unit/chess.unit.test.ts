import { describe, expect, it } from 'vitest'
import { startChess, moveChess, tickChess } from '../../game-engines/chess/chess.engine.js'

const players = {
  w: { socketId: 'white', nickname: 'Trắng' },
  b: { socketId: 'black', nickname: 'Đen' }
}
describe('Server-authoritative chess', () => {
  it('rejects illegal moves and wrong turns; detects checkmate and exports PGN', () => {
    const state = startChess(players)
    expect(() => moveChess(state, 'black', 'e7', 'e5')).toThrow(/lượt/)
    expect(() => moveChess(state, 'white', 'e2', 'e5')).toThrow(/không hợp lệ/)
    moveChess(state, 'white', 'f2', 'f3')
    moveChess(state, 'black', 'e7', 'e5')
    moveChess(state, 'white', 'g2', 'g4')
    moveChess(state, 'black', 'd8', 'h4')
    expect(state.winner).toBe('b')
    expect(state.reason).toBe('CHECKMATE')
    expect(state.pgn).toContain('Qh4#')
    expect(() => moveChess(state, 'white', 'a2', 'a3')).toThrow(/kết thúc/)
  })
  it('applies total clocks and enforces turn deadlines in casual games without a total clock', () => {
    const state = startChess(players, 30, 2)
    tickChess(state, state.lastTick + 31_000)
    expect(state.winner).toBe('b')
    expect(state.reason).toBe('TIMEOUT')
    const casual = startChess(players, -1, 2)
    moveChess(casual, 'white', 'e2', 'e4')
    tickChess(casual, casual.lastTick + 1_000_000)
    expect(casual.winner).toBeNull()
    expect(casual.reason).toBeNull()
    expect(casual.turn).toBe('w')
    expect(casual.remaining.w).toBeLessThan(0)
  })
})
