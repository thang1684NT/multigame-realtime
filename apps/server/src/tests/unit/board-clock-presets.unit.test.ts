import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { LobbyStore } from '../../modules/rooms/services/room.service.js'
import { settingsSchema } from '../../realtime/events/room.schemas.js'

afterEach(() => vi.useRealTimers())

function start(game: 'CHESS' | 'XIANGQI', clock?: { timeSeconds: number; increment: number; turnSeconds: number }) {
  vi.useFakeTimers()
  const store = new LobbyStore()
  const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Đồng hồ', game, visibility: 'PRIVATE', settings: clock })
  store.joinRoom({ socketId: 'b', nickname: 'Bình', code: room.code })
  expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
  const state = room.chessState ?? room.xiangqiState!
  vi.setSystemTime(state.startsAt!)
  return { store, room, state, tick: () => game === 'CHESS' ? store.tickChessGames() : store.tickXiangqiGames() }
}

describe.each(['CHESS', 'XIANGQI'] as const)('%s clocks', game => {
  it('defaults to 20 minutes and forfeits at 60 seconds without making a move', () => {
    const { room, state, tick } = start(game)
    expect(room.settings).toMatchObject({ mode: 'CASUAL', timeSeconds: 1200, increment: 0, turnSeconds: 60 })
    vi.advanceTimersByTime(59999)
    tick()
    expect(state.winner).toBeNull()
    vi.advanceTimersByTime(1)
    tick()
    expect(state.winner).toBe('b')
    expect(state.reason).toBe('TURN_TIMEOUT')
    expect(state.moves).toHaveLength(0)
  })

  it.each([
    [120, 1], [300, 2], [3600, 30], [5400, 7]
  ])('keeps %i seconds + %i running past a minute without a turn deadline', (timeSeconds, increment) => {
    const { store, room, state, tick } = start(game, { timeSeconds, increment, turnSeconds: 0 })
    expect(state.turnDeadlineAt).toBeUndefined()
    vi.advanceTimersByTime(61000)
    tick()
    expect(state.winner).toBeNull()
    expect(state.moves).toHaveLength(0)
    if (game === 'CHESS') {
      store.playChess('a', room.code, 'e2', 'e4')
      expect(room.chessState!.remaining.w).toBe(timeSeconds * 1000 - 61000 + increment * 1000)
    } else {
      store.playXiangqi(room.xiangqiState!.players.r.socketId, room.code, 'a3', 'a4')
      expect(room.xiangqiState!.remaining.r).toBe(timeSeconds * 1000 - 61000 + increment * 1000)
    }
    expect(state.turnDeadlineAt).toBeUndefined()
    vi.advanceTimersByTime(61000)
    tick()
    expect(state.winner).toBeNull()
  })

  it('still forfeits when the total time runs out with no turn limit', () => {
    const { state, tick } = start(game, { timeSeconds: 120, increment: 1, turnSeconds: 0 })
    vi.advanceTimersByTime(120000)
    tick()
    expect(state.winner).not.toBeNull()
    expect(state.reason).toBe('TIMEOUT')
  })

  it('resets the system deadline only after a legal move', () => {
    const { store, room, state } = start(game)
    const first = state.turnDeadlineAt!
    vi.advanceTimersByTime(12000)
    if (game === 'CHESS') {
      expect(() => store.playChess('a', room.code, 'e2', 'e5')).toThrow()
      expect(state.turnDeadlineAt).toBe(first)
      store.playChess('a', room.code, 'e2', 'e4')
    } else {
      const actor = room.xiangqiState!.players.r.socketId
      expect(() => store.playXiangqi(actor, room.code, 'a3', 'a5')).toThrow()
      expect(state.turnDeadlineAt).toBe(first)
      store.playXiangqi(actor, room.code, 'a3', 'a4')
    }
    expect(state.turnDeadlineAt).toBe(first + 12000)
  })

  it('does not retain the old turn limit when changing the clock without an explicit limit', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Đổi đồng hồ', game, visibility: 'PRIVATE' })
    store.configureRoom('a', room.code, game, { timeSeconds: 300, increment: 2 })
    expect(room.settings?.turnSeconds).toBe(0)
    store.configureRoom('a', room.code, game, { timeSeconds: 1200, increment: 0 })
    expect(room.settings?.turnSeconds).toBe(60)
  })

  it('infers the preset turn limit when creating a room without an explicit limit', () => {
    const store = new LobbyStore()
    for (const [timeSeconds, increment, turnSeconds] of [[120, 1, 0], [300, 2, 0], [1200, 0, 60], [3600, 30, 0]]) {
      const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Đồng hồ', game, visibility: 'PRIVATE', settings: { timeSeconds, increment } })
      expect(room.settings).toMatchObject({ timeSeconds, increment, turnSeconds })
    }
  })

  it('uses the system clock on a game change and restores a valid Caro turn limit', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Đổi trò chơi', game: 'CARO', visibility: 'PRIVATE', settings: { timeSeconds: 300, turnSeconds: 30 } })
    store.configureRoom('a', room.code, game, {})
    expect(room.settings).toMatchObject({ timeSeconds: 1200, increment: 0, turnSeconds: 60 })
    store.configureRoom('a', room.code, game, { timeSeconds: 120, increment: 1, turnSeconds: 0 })
    store.configureRoom('a', room.code, 'CARO', {})
    expect(room.settings?.turnSeconds).toBe(30)
    store.configureRoom('a', room.code, game, { timeSeconds: 3600, increment: 30 })
    expect(room.settings).toMatchObject({ timeSeconds: 3600, increment: 30, turnSeconds: 0 })
  })
})

it('rejects a disabled turn clock for Caro before changing the room', () => {
  const store = new LobbyStore()
  expect(() => store.createRoom({ socketId: 'a', nickname: 'An', name: 'Caro', game: 'CARO', visibility: 'PRIVATE', settings: { turnSeconds: 0 } })).toThrow('Caro cần thời gian mỗi lượt.')
  const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Cờ vua', game: 'CHESS', visibility: 'PRIVATE' })
  expect(() => store.configureRoom('a', room.code, 'CARO', { turnSeconds: 0 })).toThrow('Caro cần thời gian mỗi lượt.')
  expect(room.game).toBe('CHESS')
})

it('accepts disabling the turn limit and 90-minute custom clocks, but rejects invalid limits', () => {
  expect(settingsSchema.safeParse({ timeSeconds: 5400, increment: 30, turnSeconds: 0 }).success).toBe(true)
  expect(settingsSchema.safeParse({ turnSeconds: 5 }).success).toBe(false)
  expect(settingsSchema.safeParse({ turnSeconds: -1 }).success).toBe(false)
  expect(settingsSchema.safeParse({ turnSeconds: 301 }).success).toBe(false)
  expect(settingsSchema.safeParse({ timeSeconds: 5401 }).success).toBe(false)
})

it('uses the 60-second cap for the 20-minute ranked chess pool only', () => {
  expect(CHESS_POOLS.LONG).toMatchObject({ seconds: 1200, increment: 0, turnSeconds: 60 })
  expect(CHESS_POOLS.BLITZ.turnSeconds).toBe(0)
  expect(CHESS_POOLS.RAPID.turnSeconds).toBe(0)
})
