import { afterAll, describe, expect, it } from 'vitest'
import { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import { startChess, chessPosition } from '../game-engines/chess/chess.engine.js'

const engine = new StockfishService()
afterAll(() => engine.close())
describe('Stockfish UCI integration', () => {
  it('calculates legal moves at 500, 1500 and 3000 without changing authoritative state', async () => {
    const state = startChess({ w: { socketId: 'a', nickname: 'A' }, b: { socketId: 'b', nickname: 'B' } }, 180, 2, 0)
    const before = structuredClone(state)
    for (const elo of [500, 1500, 3000]) {
      const move = await engine.choose(state, elo)
      expect(move).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
      expect(() => chessPosition(state).move({ from: move!.slice(0, 2), to: move!.slice(2, 4), promotion: move![4] })).not.toThrow()
    }
    expect(state).toEqual(before)
  }, 15000)
  it('drops cancelled jobs and reads custom FEN positions including promotion', async () => {
    const state = startChess({ w: { socketId: 'a', nickname: 'A' }, b: { socketId: 'b', nickname: 'B' } }, 180, 2, 0)
    expect(await engine.choose(state, 1000, () => false)).toBeUndefined()
    state.fen = '7k/P7/8/8/8/8/8/7K w - - 0 1'
    const move = await engine.choose(state, 3000)
    expect(() => chessPosition(state).move({ from: move!.slice(0, 2), to: move!.slice(2, 4), promotion: move![4] })).not.toThrow()
  }, 10000)
})
