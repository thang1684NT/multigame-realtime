import { afterEach, describe, expect, it, vi } from 'vitest'
import { LobbyStore, serializeRoomForSocket } from '../../modules/rooms/services/room.service.js'
import { moveChess, startChess, tickChess } from '../../game-engines/chess/chess.engine.js'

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
  it('expires Caro turns without a total match clock and rejects late moves', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    const { store, room } = roomFor()
    expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
    expect(room.caroState?.clock).toBeUndefined()
    vi.advanceTimersByTime(15_001)
    expect(store.tickCaroGames()).toHaveLength(1)
    expect(room.caroState?.winner).toBe('O')
    expect(room.finishReason).toBe('TURN_TIMEOUT')
    expect(serializeRoomForSocket(room).finishReason).toBe('TURN_TIMEOUT')
    expect(store.applyCaroMove({ socketId: 'a', code: room.code, row: 0, col: 0 }).ok).toBe(false)
  })
  it('resets the deadline only after a legal Caro move', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    const { store, room } = roomFor()
    store.startGame({ socketId: 'a', code: room.code })
    const first = room.caroState!.turnDeadlineAt!
    vi.advanceTimersByTime(5_000)
    expect(store.applyCaroMove({ socketId: 'b', code: room.code, row: 0, col: 0 }).ok).toBe(false)
    expect(room.caroState!.turnDeadlineAt).toBe(first)
    expect(store.applyCaroMove({ socketId: 'a', code: room.code, row: 0, col: 0 }).ok).toBe(true)
    expect(room.caroState!.turnDeadlineAt).toBe(first + 5_000)
    vi.advanceTimersByTime(14_999)
    expect(store.tickCaroGames()).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(store.tickCaroGames()).toHaveLength(1)
    expect(room.caroState!.winner).toBe('X')
  })
  it('expires Chess turns without a total clock and resets after valid moves', () => {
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
    expect(state.winner).toBe('w')
    expect(state.reason).toBe('TURN_TIMEOUT')
    expect(() => moveChess(state, 'b', 'e7', 'e5')).toThrow(/kết thúc/)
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
