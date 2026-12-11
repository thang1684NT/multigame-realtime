import { afterEach, describe, expect, it, vi } from 'vitest'
import { LobbyStore, serializeRoomForSocket } from '../../modules/rooms/services/room.service.js'
import { chessPosition, moveChess, startChess, tickChess } from '../../game-engines/chess/chess.engine.js'
import { updateMatchScore } from '../../modules/games/services/match-score.service.js'
import { Chess } from 'chess.js'

afterEach(() => vi.useRealTimers())
function roomFor(game: 'CARO' | 'CHESS' = 'CARO') {
  const store = new LobbyStore()
  const { room } = store.createRoom({
    socketId: 'a',
    nickname: 'An',
    name: 'Turn test',
    game,
    visibility: 'PRIVATE',
    settings: { turnSeconds: 15, timeSeconds: -1 }
  })
  store.joinRoom({ socketId: 'b', nickname: 'Bình', code: room.code })
  return { store, room }
}
describe('Server-authoritative turn deadlines and rematch readiness', () => {
  it('skips expired Caro turns without ending the match and rejects the late player', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    const { store, room } = roomFor()
    expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
    expect(room.caroState?.clock).toBeUndefined()
    vi.advanceTimersByTime(18_001)
    expect(store.tickCaroGames()).toHaveLength(1)
    expect(room.caroState?.winner).toBeNull()
    expect(room.caroState?.currentTurn).toBe('O')
    expect(room.finishReason).toBeUndefined()
    expect(serializeRoomForSocket(room).caroState?.lastSkippedTurn?.socketId).toBe('a')
    expect(store.applyCaroMove({ socketId: 'a', code: room.code, row: 0, col: 0 }).ok).toBe(false)
    expect(store.applyCaroMove({ socketId: 'b', code: room.code, row: 0, col: 0 }).ok).toBe(true)
    expect(room.caroState?.moveCount).toBe(1)
  })
  it('resets the deadline only after a legal Caro move', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    const { store, room } = roomFor()
    store.startGame({ socketId: 'a', code: room.code })
    const first = room.caroState!.turnDeadlineAt!
    vi.advanceTimersByTime(8_000)
    expect(store.applyCaroMove({ socketId: 'b', code: room.code, row: 0, col: 0 }).ok).toBe(false)
    expect(room.caroState!.turnDeadlineAt).toBe(first)
    expect(store.applyCaroMove({ socketId: 'a', code: room.code, row: 0, col: 0 }).ok).toBe(true)
    expect(room.caroState!.turnDeadlineAt).toBe(first + 5_000)
    vi.advanceTimersByTime(14_999)
    expect(store.tickCaroGames()).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(store.tickCaroGames()).toHaveLength(1)
    expect(room.caroState!.winner).toBeNull()
    expect(room.caroState!.currentTurn).toBe('X')
  })
  it('skips Chess turns without a total clock, keeps PGN replayable and permits the next player', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    const state = startChess(
      { w: { socketId: 'a', nickname: 'An' }, b: { socketId: 'b', nickname: 'Bình' } },
      -1,
      0,
      15
    )
    const first = state.turnDeadlineAt!
    vi.advanceTimersByTime(4_000)
    expect(() => moveChess(state, 'a', 'e2', 'e5')).toThrow()
    expect(state.turnDeadlineAt).toBe(first)
    moveChess(state, 'a', 'e2', 'e4')
    expect(state.turnDeadlineAt).toBe(first + 4_000)
    vi.advanceTimersByTime(15_000)
    tickChess(state)
    expect(state.winner).toBeNull()
    expect(state.reason).toBeNull()
    expect(state.turn).toBe('w')
    expect(() => moveChess(state, 'b', 'e7', 'e5')).toThrow(/lượt/)
    moveChess(state, 'a', 'd2', 'd4')
    const replay = chessPosition(state)
    expect(replay.fen()).toBe(state.fen)
  })
  it.each(['CARO', 'CHESS'] as const)('freezes %s clocks and rejects moves during the 3-second countdown', game => {
    vi.useFakeTimers()
    const { store, room } = roomFor(game)
    store.startGame({ socketId: 'a', code: room.code })
    const state = room.caroState ?? room.chessState!
    expect(state.startsAt! - Date.now()).toBe(3000)
    if (game === 'CARO')
      expect(store.applyCaroMove({ socketId: 'a', code: room.code, row: 0, col: 0 }).ok).toBe(false)
    else expect(() => store.playChess('a', room.code, 'e2', 'e4')).toThrow(/đếm ngược/)
    vi.advanceTimersByTime(2999)
    expect(store.tickCaroGames()).toHaveLength(0)
    expect(store.tickChessGames()).toHaveLength(0)
    expect(state.winner).toBeNull()
  })
  it.each(['CARO', 'CHESS'] as const)('charges %s only for the expired turn, without awarding increment', game => {
    vi.useFakeTimers()
    const { store, room } = roomFor(game)
    room.settings!.timeSeconds = 60
    room.settings!.increment = 5
    store.startGame({ socketId: 'a', code: room.code })
    vi.advanceTimersByTime(20000)
    if (game === 'CARO') {
      store.tickCaroGames()
      expect(room.caroState!.clock!.remaining).toEqual({ X: 45000, O: 60000 })
    } else {
      store.tickChessGames()
      expect(room.chessState!.remaining).toEqual({ w: 45000, b: 60000 })
    }
  })
  it.each(['CARO', 'CHESS'] as const)('still ends %s when the total clock expires first', game => {
    vi.useFakeTimers()
    const { store, room } = roomFor(game)
    room.settings!.timeSeconds = 5
    store.startGame({ socketId: 'a', code: room.code })
    vi.advanceTimersByTime(19000)
    if (game === 'CARO') {
      store.tickCaroGames()
      expect(room.caroState!.winner).toBe('O')
      expect(room.finishReason).toBe('TIMEOUT')
    } else {
      store.tickChessGames()
      expect(room.chessState!.winner).toBe('b')
      expect(room.chessState!.reason).toBe('TIMEOUT')
    }
  })
  it('automatically defends a checked king on turn timeout instead of forfeiting or exposing it', () => {
    vi.useFakeTimers()
    const state = startChess({ w: { socketId: 'a', nickname: 'An' }, b: { socketId: 'b', nickname: 'Bình' } }, -1)
    const chess = new Chess()
    for (const move of ['f3', 'e5', 'a3', 'Qh4+']) chess.move(move)
    state.fen = chess.fen()
    state.pgn = chess.pgn()
    state.moves = chess.history()
    state.turn = chess.turn()
    state.check = true
    vi.setSystemTime(state.turnDeadlineAt!)
    tickChess(state)
    expect(state.winner).toBeNull()
    expect(state.turn).toBe('b')
    expect(state.lastSkippedTurn?.automaticMove).toBeTruthy()
    const replay = new Chess()
    replay.loadPgn(state.pgn)
    expect(replay.fen()).toBe(state.fen)
    expect(replay.get('e1')?.type).toBe('k')
  })
  it.each(['CARO', 'CHESS'] as const)('counts %s wins and draws once and retains them for rematches and reconnects', game => {
    const { store, room } = roomFor(game)
    store.startGame({ socketId: 'a', code: room.code })
    if (room.caroState) room.caroState.winner = 'X'
    if (room.chessState) room.chessState.winner = 'w'
    updateMatchScore(room)
    updateMatchScore(room)
    expect(room.matchScore?.players[0].wins).toBe(1)
    expect(room.matchScore?.completed).toBe(1)
    room.players.forEach(player => { player.ready = true })
    store.startGame({ socketId: 'a', code: room.code })
    expect(room.matchScore?.players[0].wins).toBe(1)
    if (room.caroState) room.caroState.winner = 'DRAW'
    if (room.chessState) room.chessState.winner = 'DRAW'
    updateMatchScore(room)
    expect(room.matchScore?.draws).toBe(1)
    expect(room.matchScore?.completed).toBe(2)
    store.reconnect('a', 'a2')
    expect(serializeRoomForSocket(room).matchScore?.players[0]).toMatchObject({ socketId: 'a2', wins: 1 })
  })
  it.each(['CARO', 'CHESS'] as const)(
    'requires fresh readiness from both humans for a %s rematch',
    (game) => {
      const { store, room } = roomFor(game)
      room.players.forEach((player) => {
        player.ready = true
      })
      expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
      expect(room.players.every((player) => !player.ready)).toBe(true)
      if (room.caroState) room.caroState.winner = 'X'
      if (room.chessState) room.chessState.winner = 'w'
      const match = room.matchId
      expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(false)
      room.players[0].ready = true
      expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(false)
      room.players[1].ready = true
      expect(store.startGame({ socketId: 'b', code: room.code }).ok).toBe(false)
      expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
      expect(room.matchId).not.toBe(match)
      expect(room.players.every((player) => !player.ready)).toBe(true)
    }
  )
})
