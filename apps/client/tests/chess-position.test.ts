import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { chessPositionView, replayChessPosition } from '../src/games/chess/hooks/useChessPosition'

describe('Chess presentation from authoritative position and PGN', () => {
  it('keeps captured pieces and replay correct after a skipped turn', () => {
    const chess = new Chess()
    chess.move(null)
    for (const move of ['d5', 'e4', 'dxe4']) chess.move(move)
    const state = { fen: chess.fen(), pgn: chess.pgn(), moves: chess.history() }
    expect(chessPositionView(state).captured).toEqual({ w: [], b: ['P'] })
    expect(replayChessPosition(state, 1).turn()).toBe('b')
    expect(replayChessPosition(state).fen()).toBe(state.fen)
  })
  it('lists pieces captured by each player rather than pieces missing from their own army', () => {
    const chess = new Chess()
    for (const move of ['e4', 'd5', 'exd5', 'Qxd5']) chess.move(move)
    const view = chessPositionView({ fen: chess.fen(), pgn: chess.pgn() })
    expect(view.captured).toEqual({ w: ['p'], b: ['P'] })
    expect(view.lastMove?.captured).toBe('p')
    expect(view.lastMove?.to).toBe('d5')
  })
  it('counts en passant as a real captured pawn', () => {
    const chess = new Chess()
    for (const move of ['e4', 'a6', 'e5', 'd5', 'exd6']) chess.move(move)
    expect(chessPositionView({ fen: chess.fen(), pgn: chess.pgn() }).captured).toEqual({w:['p'],b:[]})
  })
  it('does not invent captured pieces from a custom starting position or promotion', () => {
    const chess = new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1')
    chess.move('a8=Q+')
    expect(chessPositionView({ fen: chess.fen(), pgn: chess.pgn() }).captured).toEqual({w:[],b:[]})
  })
  it('identifies the checked king square for the danger effect', () => {
    const chess = new Chess()
    for (const move of ['f3','e5','g4','Qh4#']) chess.move(move)
    expect(chessPositionView({ fen: chess.fen(), pgn: chess.pgn() }).checkedKing).toBe('e1')
  })
})
