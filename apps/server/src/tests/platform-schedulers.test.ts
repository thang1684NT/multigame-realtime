import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { startScheduler } from '../jobs/scheduler.js'
import { startPlatformTick } from '../jobs/platform-tick.job.js'
import { LobbyStore, type ActiveRoom } from '../modules/rooms/services/room.service.js'

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
afterEach(() => vi.restoreAllMocks())

describe('Independent scheduler lifecycle', () => {
  it('keeps a slow job overlap guard while another scheduler advances, then stops timers', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    let release!: () => void, slowCalls = 0, ticks = 0
    const pending = new Promise<void>(resolve => { release = resolve })
    const slow = startScheduler({ name: 'slow-test', intervalMs: 15, timeoutMs: 25, immediate: true, work: async () => { slowCalls++; await pending } })
    const fast = startScheduler({ name: 'fast-test', intervalMs: 10, work: () => { ticks++ } })
    try {
      await pause(80)
      expect(slowCalls).toBe(1)
      expect(ticks).toBeGreaterThanOrEqual(3)
      expect(errors).toHaveBeenCalledWith('Scheduler slow-test failed or exceeded its deadline.')
      release(); await slow.stop(); await fast.stop()
      const stoppedAt = ticks
      await pause(35); expect(ticks).toBe(stoppedAt)
    } finally { release(); await Promise.all([slow.stop(), fast.stop()]) }
  })

  it('does not let slow config or persistence delay another room clock or Pictionary expiry', async () => {
    const store = new LobbyStore(), records: unknown[] = [], messages: string[] = []
    const clock = store.createRoom({ socketId: 'clock-a', nickname: 'Clock A', name: 'Clock test', game: 'CARO', visibility: 'PRIVATE' }).room
    expect(store.joinRoom({ socketId: 'clock-b', nickname: 'Clock B', code: clock.code }).ok).toBe(true)
    expect(store.startGame({ socketId: 'clock-a', code: clock.code }).ok).toBe(true)
    clock.caroState!.startsAt = Date.now() - 100
    clock.caroState!.turnDeadlineAt = Date.now() - 1
    clock.caroState!.clock = { remaining: { X: 0, O: 60000 }, lastTick: Date.now() - 100, incrementMs: 0 }
    const drawing = store.createRoom({ socketId: 'draw-a', nickname: 'Draw A', name: 'Drawing test', game: 'PICTIONARY', visibility: 'PRIVATE' }).room
    expect(store.joinRoom({ socketId: 'draw-b', nickname: 'Draw B', code: drawing.code }).ok).toBe(true)
    expect(store.joinRoom({ socketId: 'draw-c', nickname: 'Draw C', code: drawing.code }).ok).toBe(true)
    expect(store.startGame({ socketId: 'draw-a', code: drawing.code }).ok).toBe(true)
    drawing.pictionaryState!.roundEndsAt = new Date(Date.now() - 1).toISOString()
    let releaseConfig!: (value: []) => void, releasePersistence!: () => void
    const config = new Promise<[]>(resolve => { releaseConfig = resolve })
    const persistence = new Promise<void>(resolve => { releasePersistence = resolve })
    const prisma = { platformConfig: { findMany: vi.fn(() => config) }, matchRecord: { upsert: vi.fn(() => { records.push('upsert'); return persistence }) } } as unknown as PrismaClient
    const target = { emit: (event: string) => { messages.push(event) } }
    const io = { emit: target.emit, to: () => target, on: vi.fn(), httpServer: undefined } as unknown as Server
    const stop = startPlatformTick({ io, store, prisma, stockfish: {} as never, xiangqiBots: {} as never,
      chessMatchmaking: { tick: async () => {} } as never, xiangqiMatchmaking: { tick: async () => {} } as never,
      disconnected: new Map(), recorded: new Set(), announced: new Set(), publish: room => { messages.push('publish:' + room.code) },
      capture: vi.fn(() => persistence), isStopped: () => false, setEnabledGames: vi.fn() })
    try {
      await pause(180)
      expect(prisma.platformConfig.findMany).toHaveBeenCalledTimes(1)
      expect(clock.caroState!.winner).toBe('O')
      expect(drawing.pictionaryState!.roundIndex).toBe(1)
      expect(Date.parse(drawing.pictionaryState!.roundEndsAt)).toBeGreaterThan(Date.now())
      expect(messages).toContain('round:end')
      expect(messages).toContain('publish:' + clock.code)
      expect(records).toContain('upsert')
    } finally { releaseConfig([]); releasePersistence(); await stop() }
  })

  for (const replacement of ['version-only ABA', 'rematch'] as const) it(`drops a delayed bot result after ${replacement} while another room keeps playing`, async () => {
    const store = new LobbyStore()
    const botRoom = (name: string) => {
      const room = store.createRoom({ socketId: name, nickname: name, name, game: 'CARO', visibility: 'PRIVATE' }).room
      store.addBot(room, 'hard')
      room.players.find(player => player.isBot)!.ready = true
      expect(store.startGame({ socketId: name, code: room.code }).ok).toBe(true)
      room.caroState!.startsAt = Date.now() - 1
      room.caroState!.turnDeadlineAt = Date.now() + 60000
      const bot = room.players.find(player => player.isBot)!
      room.caroState!.currentTurn = room.caroState!.players.X.socketId === bot.socketId ? 'X' : 'O'
      return room
    }
    const delayed = botRoom('Delayed'), healthy = botRoom('Healthy')
    let resolveDelayed!: (move: { row: number; col: number }) => void, dispatched!: () => void
    const waiting = new Promise<void>(resolve => { dispatched = resolve })
    const pending = new Promise<{ row: number; col: number }>(resolve => { resolveDelayed = resolve })
    const started = new Set<string>(), publishes: string[] = []
    const caroBots = { choose: vi.fn((state: NonNullable<ActiveRoom['caroState']>) => {
      const code = state.players.X.socketId === delayed.caroState!.players.X.socketId ? delayed.code : healthy.code
      if (started.has(code)) return Promise.resolve(undefined)
      started.add(code)
      if (code === delayed.code) { dispatched(); return pending }
      return Promise.resolve({ row: 7, col: 7 })
    }) }
    const prisma = { platformConfig: { findMany: async () => [] } } as unknown as PrismaClient
    const io = { emit: vi.fn(), to: () => ({ emit: vi.fn() }) } as unknown as Server
    const stop = startPlatformTick({ io, store, prisma, caroBots, stockfish: {} as never, xiangqiBots: {} as never,
      chessMatchmaking: { tick: async () => {} } as never, xiangqiMatchmaking: { tick: async () => {} } as never,
      disconnected: new Map(), recorded: new Set(), announced: new Set(), publish: room => { publishes.push(room.code) },
      capture: async () => {}, isStopped: () => false, setEnabledGames: vi.fn() })
    try {
      await waiting
      if (replacement === 'rematch') delayed.matchId = 'replacement-match'
      delayed.version = (delayed.version ?? 0) + 1
      // Match/ply/turn can return to the same values after undo; version still distinguishes the search.
      delayed.caroState = structuredClone(delayed.caroState!)
      delayed.caroState.board[0][0] = 'X'
      resolveDelayed({ row: 7, col: 7 })
      await pause(40)
      expect(delayed.caroState.moveCount).toBe(0)
      expect(delayed.caroState.board[7][7]).toBeNull()
      expect(healthy.caroState!.moveCount).toBe(1)
      expect(healthy.caroState!.board[7][7]).not.toBeNull()
      expect(publishes).toContain(healthy.code)
      expect(publishes).not.toContain(delayed.code)
    } finally { resolveDelayed({ row: 7, col: 7 }); await stop() }
  })

  it('closes bot providers and settles tracked choices before shutdown returns', async () => {
    const store = new LobbyStore()
    const room = store.createRoom({ socketId: 'owner', nickname: 'Owner', name: 'Shutdown', game: 'CARO', visibility: 'PRIVATE' }).room
    store.addBot(room, 'hard')
    room.players.find(player => player.isBot)!.ready = true
    expect(store.startGame({ socketId: 'owner', code: room.code }).ok).toBe(true)
    room.caroState!.startsAt = Date.now() - 1
    room.caroState!.turnDeadlineAt = Date.now() + 60000
    const bot = room.players.find(player => player.isBot)!
    room.caroState!.currentTurn = room.caroState!.players.X.socketId === bot.socketId ? 'X' : 'O'
    let started!: () => void, release!: (move: { row: number; col: number }) => void, valid!: () => boolean
    const dispatched = new Promise<void>(resolve => { started = resolve })
    const pending = new Promise<{ row: number; col: number }>(resolve => { release = resolve })
    const closeBots = vi.fn(async () => { expect(valid()).toBe(false); release({ row: 7, col: 7 }) })
    const publish = vi.fn()
    const stop = startPlatformTick({ store, prisma: { platformConfig: { findMany: async () => [] } } as unknown as PrismaClient,
      io: { emit: vi.fn() } as unknown as Server, stockfish: {} as never, xiangqiBots: {} as never,
      caroBots: { choose: (_state, _difficulty, isValid) => { valid = isValid; started(); return pending } }, closeBots,
      chessMatchmaking: { tick: async () => {} } as never, xiangqiMatchmaking: { tick: async () => {} } as never,
      disconnected: new Map(), recorded: new Set(), announced: new Set(), publish, capture: async () => {}, isStopped: () => false, setEnabledGames: vi.fn() })
    try {
      await dispatched; await stop()
      expect(closeBots).toHaveBeenCalledTimes(1)
      expect(room.caroState!.moveCount).toBe(0)
      expect(publish).not.toHaveBeenCalled()
    } finally { release({ row: 7, col: 7 }) }
  })
})
