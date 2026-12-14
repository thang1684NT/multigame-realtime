import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Server, Socket } from 'socket.io'
import { prisma } from '../config/database.config.js'
import { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { afterRoomCommit, deferRoomMembership, deferredIo, RoomRuntime } from '../realtime/room-runtime.js'
import type { QueueEntry } from '../realtime/events/gateway-context.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { markMatchmakingCancelled, runMatchmakingCommand, tryStartPendingRanked } from '../modules/rooms/services/ranked-ready.js'

vi.mock('../modules/games/services/match-result.service.js', async importOriginal => ({
  ...await importOriginal<typeof import('../modules/games/services/match-result.service.js')>(),
  persistMatch: vi.fn(async () => {})
}))
const namespaces: string[] = []
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}
function fixture() {
  const namespace = 'matchmaking-runtime-' + randomUUID(); namespaces.push(namespace)
  const store = new LobbyStore(), runtime = new RoomRuntime(store, prisma, namespace), queued = new Map<string, QueueEntry>()
  const sockets = new Map<string, Socket>(), joins: Array<ReturnType<typeof vi.fn>> = []
  for (let i = 0; i < 2; i++) {
    const join = vi.fn(); joins.push(join)
    const socket = { id: 'match-socket-' + i, connected: true,
      data: { session: { accountId: 'match-account-' + i, account: { isGuest: false, displayName: 'Player ' + i } } },
      join, leave: vi.fn(), emit: vi.fn() } as unknown as Socket
    deferRoomMembership(socket); sockets.set(socket.id, socket)
    queued.set(socket.data.session.accountId, { game: 'CHESS', mode: 'RANKED', members: [socket.id], pool: 'BLITZ', rating: 800, placements: 0, since: Date.now() })
  }
  const target = { emit: vi.fn() }
  const io = deferredIo({ sockets: { sockets }, emit: target.emit, to: () => target } as unknown as Server)
  const matchmaking = new ChessMatchmaking({ io, store, runtime, prisma, queued, stockfish: { available: false } as never,
    publish: () => afterRoomCommit(() => target.emit('published')), capture: async () => {} })
  return { namespace, store, runtime, queued, sockets, joins, matchmaking }
}
afterAll(async () => {
  await prisma.roomEvent.deleteMany({ where: { namespace: { in: namespaces } } })
  await prisma.$disconnect()
})

describe('Matchmaking room transaction boundary', () => {
  it('reserves both accounts and publishes membership only after the pairing commits', async () => {
    const f = fixture(), entered = deferred(), release = deferred()
    const transact = prisma.$transaction.bind(prisma)
    const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (queries: Parameters<typeof prisma.$transaction>[0]) => {
      entered.resolve(); await release.promise; return transact(queries as never)
    }) as typeof prisma.$transaction)
    try {
      const pairing = f.matchmaking.tick()
      await entered.promise
      expect(f.store.allRooms()).toHaveLength(0)
      expect(f.queued.size).toBe(2)
      for (const join of f.joins) expect(join).not.toHaveBeenCalled()
      let checked = false
      const competing = f.runtime.run({ codes: [], actorId: 'match-account-1', event: 'test:competing' }, () => {
        checked = true
        expect(f.store.getSocketRoomCode('match-socket-1')).toBeTruthy()
      })
      await Promise.resolve(); expect(checked).toBe(false)
      release.resolve(); await Promise.all([pairing, competing])
      expect(f.store.allRooms()).toHaveLength(1)
      expect(f.queued.size).toBe(0)
      for (const join of f.joins) expect(join).toHaveBeenCalledTimes(1)
      expect(await prisma.roomEvent.count({ where: { namespace: f.namespace, event: 'matchmaking:paired' } })).toBe(1)
    } finally { release.resolve(); spy.mockRestore(); f.matchmaking.stop(); await f.runtime.stop() }
  })

  it('never persists a ranked start before its room event and recovers a lost commit receipt once', async () => {
    const f = fixture(), entered = deferred(), release = deferred()
    try {
      await f.matchmaking.tick()
      const room = f.store.allRooms()[0]
      for (const member of room.players) member.ready = true
      vi.mocked(persistMatch).mockClear()
      const transact = prisma.$transaction.bind(prisma)
      const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (queries: Parameters<typeof prisma.$transaction>[0]) => {
        entered.resolve(); await release.promise; await transact(queries as never); throw new Error('Lost receipt')
      }) as typeof prisma.$transaction)
      const start = runMatchmakingCommand(f.runtime, { codes: [room.code], actorId: 'ready-test', event: 'matchmaking:ready', actionId: randomUUID() }, () =>
        tryStartPendingRanked({ io: {} as never, store: f.store, prisma, publish: () => {} }, f.store.getRoom(room.code)!))
      try {
        await entered.promise
        expect(room.matchId).toBeUndefined()
        expect(persistMatch).not.toHaveBeenCalled()
        release.resolve(); expect(await start).toBe(true)
        expect(room.matchId).toBeTruthy()
        expect(persistMatch).toHaveBeenCalledTimes(1)
        expect(await prisma.roomEvent.count({ where: { namespace: f.namespace, event: 'matchmaking:ready' } })).toBe(1)
      } finally { release.resolve(); spy.mockRestore() }
    } finally { f.matchmaking.stop(); await f.runtime.stop() }
  })

  it('does not start after the acceptance deadline', async () => {
    const f = fixture()
    try {
      await f.matchmaking.tick()
      const room = f.store.allRooms()[0]
      for (const member of room.players) member.ready = true
      room.readyDeadlineAt = Date.now() - 1
      expect(await tryStartPendingRanked({ io: {} as never, store: f.store, prisma, publish: () => {} }, room)).toBe(false)
      expect(room.matchId).toBeUndefined()
    } finally { f.matchmaking.stop(); await f.runtime.stop() }
  })

  it('does not resurrect an accepted member cancelled while expiry waits for the room queue', async () => {
    const f = fixture(), entered = deferred(), release = deferred()
    try {
      await f.matchmaking.tick()
      const room = f.store.allRooms()[0]
      room.players[0].ready = true; room.readyDeadlineAt = Date.now() - 1
      const blocking = f.runtime.run({ codes: [room.code], actorId: 'blocking-clock', event: 'test:block' }, async () => { entered.resolve(); await release.promise })
      await entered.promise
      const expiry = (f.matchmaking as unknown as { checkReady(): Promise<void> }).checkReady()
      await Promise.resolve(); markMatchmakingCancelled(f.queued, 'match-account-0')
      release.resolve(); await Promise.all([blocking, expiry])
      expect(f.store.getRoom(room.code)).toBeUndefined()
      expect(f.queued.has('match-account-0')).toBe(false)
    } finally { release.resolve(); f.matchmaking.stop(); await f.runtime.stop() }
  })
})
