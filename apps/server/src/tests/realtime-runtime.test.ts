import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { LobbyStore, serializeRoomForSocket } from '../modules/rooms/services/room.service.js'
import { afterRoomCommit, applyStatePatch, RoomRuntime, stateDiff } from '../realtime/room-runtime.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const namespace = 'realtime-runtime-' + randomUUID()
const sockets: Socket[] = []
const users: Array<{ id: string; cookie: string; socket: Socket }> = []
let server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>
let url = ''
const ack = (socket: Socket, event: string, payload: unknown = {}) =>
  socket.timeout(10000).emitWithAck(event, payload)

async function socketFor(cookie: string) {
  const socket = connect(url, {
    transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie }
  })
  sockets.push(socket)
  await Promise.race([
    once(socket, 'connect'),
    once(socket, 'connect_error').then(([error]) => { throw error })
  ])
  return socket
}

async function start() {
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing local test address')
  url = `http://127.0.0.1:${address.port}`
}

async function create(game: 'CARO' | 'CHESS' | 'XIANGQI') {
  for (const user of users) await ack(user.socket, 'room:leave')
  const created = await ack(users[0].socket, 'room:create', {
    nickname: 'Runtime A', name: 'Runtime regression', game, visibility: 'PRIVATE',
    settings: game === 'XIANGQI' ? { xiangqiVariant: 'HIDDEN' } : {}
  })
  expect(created.ok).toBe(true)
  const code: string = created.room.code
  expect(await ack(users[1].socket, 'room:join', { nickname: 'Runtime B', code })).toMatchObject({ ok: true })
  for (const user of users) {
    await prisma.xuWallet.upsert({ where: { accountId: user.id }, create: { accountId: user.id, balance: 5000 }, update: { balance: 5000 } })
    expect(await ack(user.socket, 'room:xu-accept', { code, requestId: randomUUID() })).toMatchObject({ ok: true })
  }
  expect(await ack(users[0].socket, 'game:start', { code })).toMatchObject({ ok: true })
  const room = server.store.getRoom(code)!
  const now = Date.now()
  if (room.chessState) Object.assign(room.chessState, { startsAt: now - 1, lastTick: now, turnDeadlineAt: now + 60000 })
  if (room.xiangqiState) Object.assign(room.xiangqiState, { startsAt: now - 1, lastTick: now, turnDeadlineAt: now + 60000 })
  if (room.caroState) {
    room.caroState.startsAt = now - 1
    room.caroState.turnDeadlineAt = now + 60000
    if (room.caroState.clock) room.caroState.clock.lastTick = now
  }
  return room
}

beforeAll(async () => {
  await start()
  for (let index = 0; index < 2; index++) {
    const response = await request(server.app).post('/api/auth/guest').send({})
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    users.push({ id: response.body.id, cookie, socket: await socketFor(cookie) })
  }
}, 30000)

afterAll(async () => {
  for (const socket of sockets) socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.roomEvent.deleteMany({ where: { namespace: { startsWith: namespace } } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace: { startsWith: namespace } } })
  await prisma.runtimeSnapshot.deleteMany({ where: { id: namespace } })
  await prisma.$disconnect()
})

describe('Room command durability over real local sockets', () => {
  it.each(['CARO', 'CHESS'] as const)('%s commits once for concurrent retries and rejects a changed payload', async game => {
    const room = await create(game)
    const input = game === 'CARO'
      ? { code: room.code, row: 7, col: 7, clientActionId: randomUUID() }
      : { code: room.code, from: 'e2', to: 'e4', clientActionId: randomUUID() }
    const event = game === 'CARO' ? 'caro:move' : 'chess:move'
    const replies = await Promise.all([ack(users[0].socket, event, input), ack(users[0].socket, event, input)])
    expect(replies.every(reply => reply.ok)).toBe(true)
    expect(replies[1]).toEqual(replies[0])
    const saved = await prisma.roomEvent.findMany({
      where: { namespace, actorId: users[0].id, actionId: input.clientActionId }
    })
    expect(saved).toHaveLength(1)
    expect(saved[0].event).toBe(event)
    expect(saved[0].sequence).toBeGreaterThan(0)
    if (game === 'CARO') expect(server.store.getRoom(room.code)!.caroState!.moveCount).toBe(1)
    else expect(server.store.getRoom(room.code)!.chessState!.moves).toEqual(['e4'])
    const conflicting = game === 'CARO' ? { ...input, col: 8 } : { ...input, to: 'e3' }
    expect(await ack(users[0].socket, event, conflicting)).toMatchObject({ ok: false })
    expect(await prisma.roomEvent.count({ where: { namespace, actionId: input.clientActionId } })).toBe(1)
  })

  it('rejects a stale expectedVersion but returns a committed retry before checking its old version', async () => {
    const room = await create('CHESS')
    const version = room.version!
    expect(version).toBeGreaterThan(0)
    expect(await ack(users[0].socket, 'chess:move', {
      code: room.code, from: 'e2', to: 'e4', expectedVersion: version - 1, clientActionId: randomUUID()
    })).toMatchObject({ ok: false })
    expect(server.store.getRoom(room.code)!.chessState!.moves).toEqual([])
    const input = {
      code: room.code, from: 'e2', to: 'e4', expectedVersion: server.store.getRoom(room.code)!.version, clientActionId: randomUUID()
    }
    const response = await ack(users[0].socket, 'chess:move', input)
    expect(response.ok).toBe(true)
    expect(await ack(users[0].socket, 'chess:move', input)).toEqual(response)
    expect(server.store.getRoom(room.code)!.chessState!.moves).toEqual(['e4'])
  })

  it('replays acknowledged hidden captures from the event log and keeps the vault private after restart', async () => {
    const room = await create('XIANGQI')
    const actor = room.xiangqiState!.players.r.socketId === users[0].socket.id ? users[0] : users[1]
    const opponent = actor === users[0] ? users[1] : users[0]
    const input = { code: room.code, from: 'b2', to: 'b9', clientActionId: randomUUID() }
    const response = await ack(actor.socket, 'xiangqi:move', input)
    expect(response.ok).toBe(true)
    const own = (await ack(actor.socket, 'state:sync')).result
    const identity = own.xiangqiState.captures[0].identity
    expect(identity).toBeTruthy()
    expect((await ack(opponent.socket, 'state:sync')).result.xiangqiState.captures[0].identity).toBeNull()
    expect(own).not.toHaveProperty('xiangqiVault')
    const event = await prisma.roomEvent.findUniqueOrThrow({
      where: { namespace_actorId_actionId: { namespace, actorId: actor.id, actionId: input.clientActionId } }
    })
    expect(event.delta).toBeTruthy()
    await platform.stop()
    await new Promise<void>(resolve => server.io.close(() => resolve()))
    // With no checkpoint or legacy snapshot, replay must include the acknowledged event.
    await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
    await prisma.runtimeSnapshot.deleteMany({ where: { id: namespace } })
    server = createRealtimeServer(prisma)
    await start()
    for (const user of users) user.socket = await socketFor(user.cookie)
    const restored = (await ack(actor.socket, 'state:sync')).result
    expect(restored.matchId).toBe(own.matchId)
    expect(restored.xiangqiState.moves).toEqual(own.xiangqiState.moves)
    expect(restored.xiangqiState.captures[0].identity).toBe(identity)
    expect(restored).not.toHaveProperty('xiangqiVault')
    expect((await ack(opponent.socket, 'state:sync')).result.xiangqiState.captures[0].identity).toBeNull()
    expect(await ack(actor.socket, 'xiangqi:move', input)).toEqual(response)
    expect(await prisma.roomEvent.count({ where: { namespace, actionId: input.clientActionId } })).toBe(1)
  }, 20000)

  it('records the leaving player result in the durable command before removing the game state', async () => {
    const room = await create('CHESS')
    const matchId = room.matchId!
    expect(await ack(users[0].socket, 'room:leave')).toMatchObject({ ok: true })
    const saved = await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })
    expect(saved.status).toBe('FINISHED')
    expect(saved.result).toMatchObject({ reason: 'LEFT_ROOM', draw: false, winners: [users[1].socket.id] })
    const leave = await prisma.roomEvent.findFirstOrThrow({
      where: { namespace, roomCode: room.code, event: 'room:leave', actorId: users[0].id }, orderBy: { sequence: 'desc' }
    })
    expect(leave.response).toMatchObject({
      __runtimeResult: 'room-command-v1', projection: { room: { matchId, chessState: { reason: 'LEFT_ROOM' } }, abort: false }
    })
    expect(server.store.getRoom(room.code)!.chessState).toBeNull()
    expect(server.store.getSocketRoomCode(users[0].socket.id!)).toBeUndefined()
  })
})

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('RoomRuntime queue and draft isolation', () => {
  it('hides a staged command until commit, keeps same-room FIFO and lets another room progress', async () => {
    const store = new LobbyStore()
    const first = store.createRoom({ socketId: 'fifo-a', nickname: 'FIFO A', name: 'FIFO room', game: 'CARO', visibility: 'PRIVATE' }).room
    const other = store.createRoom({ socketId: 'fifo-b', nickname: 'FIFO B', name: 'Other room', game: 'CARO', visibility: 'PRIVATE' }).room
    const testNamespace = namespace + '-fifo'
    const runtime = new RoomRuntime(store, prisma, testNamespace)
    const entered = deferred(), unblock = deferred()
    const visits: string[] = []
    let effect = false
    const firstTask = runtime.run({ codes: [first.code], actorId: 'actor-a', event: 'test:first' }, async () => {
      store.getRoom(first.code)!.name = 'First committed'
      afterRoomCommit(() => { effect = true })
      visits.push('first-start')
      entered.resolve()
      await unblock.promise
      visits.push('first-end')
      return { ok: true }
    })
    await entered.promise
    expect(store.getRoom(first.code)).toBe(first)
    expect(first.name).toBe('FIFO room')
    expect(effect).toBe(false)
    const nextTask = runtime.run({ codes: [first.code], actorId: 'actor-c', event: 'test:next' }, () => {
      visits.push('next')
      expect(store.getRoom(first.code)!.name).toBe('First committed')
      store.getRoom(first.code)!.name = 'Next committed'
      return { ok: true }
    })
    await runtime.run({ codes: [other.code], actorId: 'actor-b', event: 'test:other' }, () => {
      store.getRoom(other.code)!.name = 'Independent committed'
      return { ok: true }
    })
    expect(other.name).toBe('Independent committed')
    expect(visits).toEqual(['first-start'])
    unblock.resolve()
    await Promise.all([firstTask, nextTask])
    expect(visits).toEqual(['first-start', 'first-end', 'next'])
    expect(store.getRoom(first.code)).toBe(first)
    expect(first.name).toBe('Next committed')
    expect(effect).toBe(true)
    expect(runtime.sequence(first.code)).toBe(2)
    await runtime.stop()
    await prisma.roomEvent.deleteMany({ where: { namespace: testNamespace } })
  })

  it('does not apply state or emit effects when a durable transaction fails', async () => {
    const store = new LobbyStore()
    const room = store.createRoom({ socketId: 'failure-a', nickname: 'Failure A', name: 'Before failure', game: 'CARO', visibility: 'PRIVATE' }).room
    const runtime = new RoomRuntime(store, prisma, namespace + '-failure')
    const input = { codes: [room.code], actorId: 'failure-actor', event: 'test:failure', actionId: randomUUID(), payload: { name: 'After retry' } }
    const spy = vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('Injected local storage failure'))
    let emitted = false
    try {
      await expect(runtime.run(input, () => {
        store.getRoom(room.code)!.name = 'Must not become visible'
        afterRoomCommit(() => { emitted = true })
        return { ok: true }
      })).rejects.toMatchObject({ code: 'COMMIT_UNCERTAIN' })
      expect(room.name).toBe('Before failure')
      expect(emitted).toBe(false)
      expect(runtime.sequence(room.code)).toBe(0)
    } finally {
      spy.mockRestore()
    }
    await expect(runtime.run({ ...input, payload: { name: 'Changed retry' } }, () => ({ ok: true })))
      .rejects.toMatchObject({ code: 'ACTION_ID_CONFLICT' })
    expect(await runtime.run(input, () => {
      store.getRoom(room.code)!.name = 'After retry'
      return { ok: true }
    })).toEqual({ ok: true })
    expect(room.name).toBe('After retry')
    expect(runtime.sequence(room.code)).toBe(1)
    await runtime.stop()
  })

  it('reconciles an ambiguous commit by action ID without applying the command twice', async () => {
    const store = new LobbyStore()
    const room = store.createRoom({ socketId: 'uncertain-a', nickname: 'Uncertain A', name: 'Before commit', game: 'CARO', visibility: 'PRIVATE' }).room
    const testNamespace = namespace + '-uncertain'
    const runtime = new RoomRuntime(store, prisma, testNamespace)
    const actionId = randomUUID()
    const input = { codes: [room.code], actorId: 'uncertain-actor', event: 'test:uncertain', actionId, payload: { name: 'Committed once' } }
    const transact = prisma.$transaction.bind(prisma)
    const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (transactions: Parameters<typeof prisma.$transaction>[0]) => {
      await transact(transactions as never)
      throw new Error('Injected lost commit receipt')
    }) as typeof prisma.$transaction)
    let workCount = 0
    try {
      await expect(runtime.run(input, () => {
        workCount++
        store.getRoom(room.code)!.name = 'Committed once'
        return { ok: true, accepted: actionId }
      })).rejects.toMatchObject({ code: 'COMMIT_UNCERTAIN' })
    } finally { spy.mockRestore() }
    expect(room.name).toBe('Before commit')
    expect(await prisma.roomEvent.count({ where: { namespace: testNamespace, actionId } })).toBe(1)
    expect(await runtime.run(input, () => { workCount++; return { ok: false } })).toEqual({ ok: true, accepted: actionId })
    expect(workCount).toBe(1)
    expect(room.name).toBe('Committed once')
    expect(runtime.sequence(room.code)).toBe(1)
    await runtime.stop()
    await prisma.roomEvent.deleteMany({ where: { namespace: testNamespace } })
  })

  it('reconciles every room in an ambiguous multi-room transaction and schedules their checkpoints', async () => {
    const store = new LobbyStore()
    const first = store.createRoom({ socketId: 'multi-a', nickname: 'Multi A', name: 'Old first', game: 'CARO', visibility: 'PRIVATE' }).room
    const second = store.createRoom({ socketId: 'multi-b', nickname: 'Multi B', name: 'Old second', game: 'CARO', visibility: 'PRIVATE' }).room
    const testNamespace = namespace + '-multi'
    const dirty: string[] = []
    const runtime = new RoomRuntime(store, prisma, testNamespace, code => { dirty.push(code) })
    const input = { codes: [first.code, second.code], actorId: 'multi-actor', event: 'test:multi', actionId: randomUUID(), payload: { swap: true } }
    const transact = prisma.$transaction.bind(prisma)
    const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (transactions: Parameters<typeof prisma.$transaction>[0]) => {
      await transact(transactions as never)
      throw new Error('Injected lost multi-room commit receipt')
    }) as typeof prisma.$transaction)
    try {
      await expect(runtime.run(input, () => {
        store.getRoom(first.code)!.name = 'New first'
        store.getRoom(second.code)!.name = 'New second'
        return { ok: true }
      })).rejects.toMatchObject({ code: 'COMMIT_UNCERTAIN' })
    } finally { spy.mockRestore() }
    expect(first.name).toBe('Old first')
    expect(second.name).toBe('Old second')
    await expect(runtime.run({ codes: [second.code], actorId: 'another-actor', event: 'test:blocked' }, () => ({ ok: true })))
      .rejects.toMatchObject({ code: 'COMMIT_UNCERTAIN' })
    expect(await runtime.run(input, () => { throw new Error('Committed work must not rerun') })).toEqual({ ok: true })
    expect(first.name).toBe('New first')
    expect(second.name).toBe('New second')
    expect(runtime.sequence(first.code)).toBe(1)
    expect(runtime.sequence(second.code)).toBe(1)
    expect(dirty.sort()).toEqual([first.code, second.code].sort())
    await runtime.stop()
    await prisma.roomEvent.deleteMany({ where: { namespace: testNamespace } })
  })

  it('replays exact server clock and hidden vault changes without exposing private data', async () => {
    const store = new LobbyStore()
    const room = store.createRoom({ socketId: 'hidden-red', nickname: 'Red', name: 'Hidden replay', game: 'XIANGQI', visibility: 'PRIVATE', settings: { xiangqiVariant: 'HIDDEN' } }).room
    expect(store.joinRoom({ socketId: 'hidden-black', nickname: 'Black', code: room.code }).ok).toBe(true)
    expect(store.startGame({ socketId: 'hidden-red', code: room.code }).ok).toBe(true)
    const testNamespace = namespace + '-exact'
    const runtime = new RoomRuntime(store, prisma, testNamespace)
    const actionId = randomUUID()
    await runtime.run({ codes: [room.code], actorId: 'hidden-actor', event: 'test:seed' }, () => {
      const draft = store.getRoom(room.code)!
      draft.name = 'Persisted hidden replay'
      draft.xiangqiState!.startsAt = Date.now() - 1
      draft.xiangqiState!.lastTick = Date.now()
      draft.xiangqiState!.turnDeadlineAt = Date.now() + 60000
      return { ok: true }
    })
    // A seed checkpoint represents an existing room; only subsequent events need replay.
    const checkpoint = store.exportRoom(room.code)!
    await prisma.roomCheckpoint.create({ data: { namespace: testNamespace, roomCode: room.code, sequence: runtime.sequence(room.code), state: JSON.parse(JSON.stringify(checkpoint)) } })
    const red = room.xiangqiState!.players.r.socketId
    await runtime.run({ codes: [room.code], actorId: 'hidden-actor', event: 'xiangqi:move', actionId, payload: { from: 'b2', to: 'b9' } }, () => {
      store.playXiangqi(red, room.code, 'b2', 'b9')
      return { ok: true }
    })
    const recorded = store.exportRoom(room.code)!
    expect(recorded.xiangqiVault).toBeTruthy()
    const owner = serializeRoomForSocket(room, red)
    const other = room.xiangqiState!.players.b.socketId
    expect(owner.xiangqiState!.captures[0].identity).toBeTruthy()
    expect(serializeRoomForSocket(room, other).xiangqiState!.captures[0].identity).toBeNull()
    const recovered = new LobbyStore()
    const replay = new RoomRuntime(recovered, prisma, testNamespace)
    await replay.restore()
    expect(recovered.exportRoom(room.code)).toEqual(recorded)
    expect(serializeRoomForSocket(recovered.getRoom(room.code)!, red)).not.toHaveProperty('xiangqiVault')
    expect(serializeRoomForSocket(recovered.getRoom(room.code)!, other).xiangqiState!.captures[0].identity).toBeNull()
    await Promise.all([runtime.stop(), replay.stop()])
    await prisma.roomEvent.deleteMany({ where: { namespace: testNamespace } })
    await prisma.roomCheckpoint.deleteMany({ where: { namespace: testNamespace } })
  })

  it('round-trips deletion, array growth and zero clock values through delta patches', () => {
    const before = { clock: { remaining: 900, deadline: 1234 }, actions: [{ ply: 1 }], removed: true }
    const after = { clock: { remaining: 0, deadline: 4567 }, actions: [{ ply: 1 }, { ply: 2 }] }
    expect(applyStatePatch(before, stateDiff(before, after))).toEqual(after)
    expect(before.clock.remaining).toBe(900)
  })
})
