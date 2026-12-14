import { afterEach, describe, expect, it } from 'vitest'
import { caroEngine } from '../../game-engines/caro/caro.engine.js'
import { caroBot, chessBot } from '../../game-engines/shared/bot.providers.js'
import { startChess, moveChess, chessPosition } from '../../game-engines/chess/chess.engine.js'
import { gameDefinitions } from '../../game-engines/registry/game-engine.registry.js'
import { pictionaryEngine } from '../../game-engines/pictionary/pictionary.engine.js'
import { filterChatText, setBlockedWords } from '../../modules/chat/services/chat-filter.service.js'

const players = { X: { socketId: 'a', nickname: 'An' }, O: { socketId: 'b', nickname: 'Bình' } }
afterEach(() => setBlockedWords([]))
describe('Extensible game contract and bot limits', () => {
  it('chooses immediate Caro wins and blocks forced losses without mutating the board', () => {
    const state = caroEngine.onStart(players)
    state.board[7][2] = 'O'
    for (let col = 3; col <= 6; col++) state.board[7][col] = 'X'
    state.moveCount = 5
    const before = structuredClone(state)
    expect(caroBot(state, 'hard')).toMatchObject({ row: 7, col: 7 })
    expect(state).toEqual(before)
    state.currentTurn = 'O'
    expect(caroBot(state, 'hard')).toMatchObject({ row: 7, col: 7 })
    state.winner = 'X'
    expect(caroBot(state, 'hard')).toBeUndefined()
  })
  it('keeps bot chess moves legal for every difficulty and handles finished positions', () => {
    const state = startChess({ w: players.X, b: players.O }, -1)
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const before = structuredClone(state)
      const move = chessBot(state, difficulty)!
      expect(() =>
        moveChess(structuredClone(state), 'a', move.from, move.to, move.promotion)
      ).not.toThrow()
      expect(state).toEqual(before)
    }
    state.winner = 'DRAW'
    expect(chessBot(state, 'easy')).toBeUndefined()
  })
  it('supports castling and en passant through the same authoritative chess engine', () => {
    const state = startChess({ w: players.X, b: players.O }, -1)
    for (const [from, to] of [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
      ['b8', 'c6'],
      ['f1', 'c4'],
      ['g8', 'f6'],
      ['e1', 'g1']
    ])
      moveChess(state, state.players[state.turn].socketId, from, to)
    expect(chessPosition(state).get('g1')?.type).toBe('k')
    expect(chessPosition(state).get('f1')?.type).toBe('r')
    const other = startChess({ w: players.X, b: players.O }, -1)
    for (const [from, to] of [
      ['e2', 'e4'],
      ['a7', 'a6'],
      ['e4', 'e5'],
      ['d7', 'd5'],
      ['e5', 'd6']
    ])
      moveChess(other, other.players[other.turn].socketId, from, to)
    expect(chessPosition(other).get('d5')).toBeUndefined()
    expect(chessPosition(other).get('d6')).toMatchObject({ type: 'p', color: 'w' })
  })
  it('validates plugin actions without mutation and hides Pictionary secrets from spectators', () => {
    const state = caroEngine.onStart(players)
    gameDefinitions.CARO.validateAction(state, 'a', { row: 7, col: 7 })
    expect(state.board[7][7]).toBeNull()
    expect(() => gameDefinitions.CARO.validateAction(state, 'b', { row: 7, col: 7 })).toThrow()
    const pict = pictionaryEngine.onStart([
      players.X,
      players.O,
      { socketId: 'c', nickname: 'Chi' }
    ])
    const publicState = gameDefinitions.PICTIONARY.visibleStateForPlayer(pict, 'spectator')
    expect(publicState.secretWord).toBeNull()
    expect(publicState).not.toHaveProperty('wordPack')
    expect(publicState).not.toHaveProperty('usedWords')
    expect(gameDefinitions.PICTIONARY.visibleStateForPlayer(pict, 'a').secretWord).toBe(
      pict.secretWord
    )
  })
  it('treats administrator filter words as literal text, including regex characters', () => {
    setBlockedWords(['a+b', 'ví dụ'])
    expect(filterChatText('A+B, VÍ DỤ và aaab')).toBe('***, *** và aaab')
  })
})
