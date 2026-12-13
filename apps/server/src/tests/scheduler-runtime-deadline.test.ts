import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Server } from 'socket.io'
import { prisma } from '../config/database.config.js'
import { startPlatformTick } from '../jobs/platform-tick.job.js'
import { outcome } from '../modules/games/services/match-result.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { persistRoomProjection, RoomRuntime } from '../realtime/room-runtime.js'

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
afterAll(() => prisma.$disconnect())

describe('Authoritative deadline and room queue integration', () => {
  for (const order of ['move-first', 'timeout-first'] as const) it(`${order}: a queued move crossing the deadline commits one timeout and one Elo result`, async () => {
    const namespace = 'deadline-race-' + randomUUID(), store = new LobbyStore()
    const accounts = await Promise.all(['A', 'B'].map(displayName => prisma.account.create({ data: { displayName, isGuest: false } })))
    const room = store.createRoom({ socketId: 'deadline-a', nickname: 'Deadline A', name: 'Deadline race', game: 'CARO', visibility: 'PRIVATE' }).room
    expect(store.joinRoom({ socketId: 'deadline-b', nickname: 'Deadline B', code: room.code }).ok).toBe(true)
    expect(store.startGame({ socketId: 'deadline-a', code: room.code }).ok).toBe(true)
    room.settings!.mode = 'RANKED'
    room.players.forEach((player, index) => Object.assign(player, { accountId: accounts[index].id, registered: true, connected: true }))
    const matchId = room.matchId!, initialNow = Date.now()
    let now = initialNow
    const date = vi.spyOn(Date, 'now').mockImplementation(() => now)
    Object.assign(room.caroState!, { startsAt: now - 100, currentTurn: 'X', turnDeadlineAt: now + 60000,
      clock: { lastTick: now, remaining: { X: 20, O: 60000 }, incrementMs: 0 } })
    const runtime = new RoomRuntime(store, prisma, namespace)
    const entered = deferred(), release = deferred(), queuedTimeout = deferred()
    const run = runtime.run.bind(runtime)
    const admission = vi.spyOn(runtime, 'run').mockImplementation(((input: Parameters<typeof runtime.run>[0], work: () => unknown) => {
      const result = run(input, work)
      if (input.event === 'clock:deadline') queuedTimeout.resolve()
      return result
    }) as typeof runtime.run)
    const blocker = runtime.run({ codes: [room.code], actorId: 'queue-blocker', event: 'test:blocker' }, async () => { entered.resolve(); await release.promise })
    await entered.promise
    const publications: unknown[] = []
    const io = { emit: vi.fn(), to: () => ({ emit: vi.fn() }) } as unknown as Server
    const stop = startPlatformTick({ io, store, prisma, runtime, stockfish: {} as never, xiangqiBots: {} as never,
      chessMatchmaking: { tick: async () => {} } as never, xiangqiMatchmaking: { tick: async () => {} } as never,
      disconnected: new Map(), recorded: new Set(), announced: new Set([matchId]), publish: current => { publications.push(outcome(current)) },
      capture: async () => {}, isStopped: () => false, setEnabledGames: vi.fn() })
    const move = () => runtime.run({ codes: [room.code], actorId: accounts[0].id, event: 'caro:move', actionId: randomUUID() }, () => {
      const response = store.applyCaroMove({ socketId: 'deadline-a', code: room.code, row: 7, col: 7 })
      const current = store.getRoom(room.code)!
      return outcome(current) ? { __runtimeResult: 'room-command-v1', response: { ok: response.ok }, projection: { room: structuredClone(current), abort: false } } : response
    })
    let movement: ReturnType<typeof move> | undefined
    try {
      if (order === 'move-first') movement = move()
      now = initialNow + 25
      await Promise.race([queuedTimeout.promise, pause(1000).then(() => { throw new Error('Clock scheduler did not queue the deadline') })])
      if (order === 'timeout-first') movement = move()
      release.resolve(); await blocker
      const response = await movement!
      // Both terminal paths may project; transaction guards must still update Elo exactly once.
      await persistRoomProjection(prisma, response, runtime)
      await stop(); await runtime.stop()
      expect(room.caroState!.winner).toBe('O')
      expect(room.finishReason).toBe('TIMEOUT')
      expect(room.caroState!.moveCount).toBe(0)
      expect(room.caroState!.board[7][7]).toBeNull()
      const events = await prisma.roomEvent.findMany({ where: { namespace }, orderBy: { sequence: 'asc' } })
      const transitions = events.filter(event => (event.delta as Array<{ path: string[]; value?: unknown }>).some(patch => patch.path.join('.') === 'caroState.winner' && patch.value === 'O'))
      expect(transitions).toHaveLength(1)
      expect(transitions[0].event).toBe(order === 'move-first' ? 'caro:move' : 'clock:deadline')
      const record = await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })
      expect(record).toMatchObject({ status: 'FINISHED', result: { reason: 'TIMEOUT', winners: ['deadline-b'], draw: false } })
      expect(await prisma.ratingChange.count({ where: { matchId } })).toBe(2)
      const ratings = await prisma.rating.findMany({ where: { accountId: { in: accounts.map(account => account.id) }, game: 'CARO' } })
      expect(ratings).toHaveLength(2)
      for (const rating of ratings) expect(rating).toMatchObject({ played: 1, rankedPlayed: 1 })
      expect(publications.filter(Boolean).length).toBeLessThanOrEqual(1)
    } finally {
      release.resolve(); await stop(); await runtime.stop(); admission.mockRestore(); date.mockRestore()
      await prisma.roomEvent.deleteMany({ where: { namespace } })
      await prisma.matchRecord.deleteMany({ where: { id: matchId } })
      await prisma.account.deleteMany({ where: { id: { in: accounts.map(account => account.id) } } })
    }
  }, 10000)
})
