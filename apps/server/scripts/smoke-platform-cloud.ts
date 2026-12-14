import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { prisma } from '../src/config/database.config.js'
import { connectRedis } from '../src/config/redis.config.js'
import { createRealtimeServer } from '../src/realtime/socket.server.js'
import { installPlatform } from '../src/realtime/socket.registry.js'
import { configureSharedRuntime, runtimeKey } from '../src/infrastructure/cache/shared-runtime.js'

const snapshotKey = 'smoke-' + randomUUID()
let server = createRealtimeServer(prisma)
const clients: Socket[] = [],
  ids: string[] = []
const createdRoomIds = new Set<string>()
const createdMatchIds = new Set<string>()
let redis: Awaited<ReturnType<typeof connectRedis>> | null = null
let platform: Awaited<ReturnType<typeof installPlatform>> | null = null
const ack = (socket: Socket, event: string, input: unknown = {}) =>
  socket.timeout(30000).emitWithAck(event, input)
try {
  redis = await connectRedis()
  configureSharedRuntime(redis, snapshotKey)
  platform = await installPlatform(server.io, server.store, prisma, redis, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  assert(address && typeof address !== 'string')
  let url = `http://127.0.0.1:${address.port}`
  const cookies: string[] = []
  for (let i = 0; i < 3; i++) {
    const name = 'sm' + randomUUID().replaceAll('-', '').slice(0, 16)
    const response = await fetch(url + '/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: name,
        email: name + '@example.test',
        displayName: 'Cloud check ' + i,
        password: randomUUID() + '!aA',
      }),
    })
    assert.equal(response.status, 200)
    const account = (await response.json()) as { id: string }
    ids.push(account.id)
    const cookie = response.headers.getSetCookie()[0].split(';')[0]
    cookies.push(cookie)
    const socket = connect(url, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Cookie: cookie },
    })
    clients.push(socket)
    await Promise.race([
      once(socket, 'connect'),
      once(socket, 'connect_error').then(() => {
        throw new Error('Connection failed')
      }),
    ])
  }
  const [host, opponent, outsider] = clients
  const created = await ack(host, 'room:create', {
    nickname: 'Cloud check',
    name: snapshotKey,
    game: 'CHESS',
    visibility: 'PRIVATE',
  })
  assert.equal(created.ok, true)
  let code = created.room.code
  assert.equal((await ack(opponent, 'room:join', { nickname: 'Cloud check', code })).ok, true)
  const messageInput = { code, text: 'Cloud durable message', clientMessageId: randomUUID() }
  const sent = await ack(host, 'chat:send', messageInput)
  assert.equal(sent.ok, true)
  const initialRoomId = server.store.getRoom(code)?.id
  if (initialRoomId) createdRoomIds.add(initialRoomId)
  assert.equal((await ack(host, 'chat:send', messageInput)).message.id, sent.message.id)
  assert.equal(
    (await ack(opponent, 'chat:react', { code, messageId: sent.message.id, emoji: '👍' })).ok,
    true
  )
  assert.equal((await ack(outsider, 'chat:history', { code })).ok, false)
  assert.equal(
    (await ack(opponent, 'chat:history', { code })).messages.find(
      (item: { id: string }) => item.id === sent.message.id
    ).reactions['👍'],
    1
  )
  await platform.capture()
  for (const socket of [host, opponent]) assert.equal((await ack(socket, 'room:leave')).ok, true)
  assert.equal((await ack(host, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'BLITZ' })).ok, true)
  assert.equal((await ack(opponent, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'BLITZ' })).ok, true)
  code = (await ack(host, 'state:sync')).result.code
  for (const socket of [host, opponent])
    assert.equal((await ack(socket, 'room:ready', { code, ready: true })).ok, true)
  const room = server.store.getRoom(code)!
  assert(room.matchId && room.chessState)
  if (room.id) createdRoomIds.add(room.id)
  createdMatchIds.add(room.matchId)
  await new Promise(resolve => setTimeout(resolve, Math.max(0, room.chessState!.startsAt - Date.now()) + 50))
  const actionIds: string[] = []
  let lastAction!: { code: string; from: string; to: string; clientActionId: string }
  let lastResponse: unknown
  for (const [socket, from, to] of [
    [host, 'f2', 'f3'],
    [opponent, 'e7', 'e5'],
    [host, 'g2', 'g4'],
    [opponent, 'd8', 'h4'],
  ] as const) {
    const input = { code, from, to, clientActionId: randomUUID() }
    actionIds.push(input.clientActionId)
    const first = await ack(socket, 'chess:move', input)
    assert.equal(first.ok, true)
    assert.deepEqual(await ack(socket, 'chess:move', input), first)
    lastAction = input
    lastResponse = first
  }
  await platform.capture()
  const match = await prisma.matchRecord.findUniqueOrThrow({
    where: { id: server.store.getRoom(code)!.matchId! },
  })
  assert.equal(match.status, 'FINISHED')
  assert.equal(await prisma.chessRatingChange.count({ where: { matchId: match.id } }), 2)
  assert.equal(await prisma.roomEvent.count({ where: { namespace: snapshotKey, actionId: { in: actionIds } } }), 4)
  assert((await prisma.roomCheckpoint.findUniqueOrThrow({ where: { namespace_roomCode: { namespace: snapshotKey, roomCode: code } } })).sequence >= 4)
  assert.equal(
    (
      await prisma.chessRating.findUniqueOrThrow({
        where: { ownerKey_pool: { ownerKey: 'user:' + ids[1], pool: 'BLITZ' } },
      })
    ).rating,
    832
  )
  const response = await fetch(url + '/api/matches/' + match.id, {
    headers: { Cookie: cookies[0] },
  })
  assert.equal(response.status, 200)
  assert(
    ((await response.json()) as { finalState: { pgn: string } }).finalState.pgn.includes('Qh4#')
  )
  const beforeRestart = await ack(host, 'state:sync')
  assert.equal(beforeRestart.ok, true)
  const moves = structuredClone(beforeRestart.result.chessState.moves)
  const ratings = beforeRestart.result.ratingResults.map((item: { before: number; after: number; placementPlayed: number }) => ({
    before: item.before, after: item.after, placementPlayed: item.placementPlayed
  }))
  const eventCount = await prisma.roomEvent.count({ where: { namespace: snapshotKey, actionId: { in: actionIds } } })
  for (const client of clients) client.disconnect()
  await platform.stop()
  platform = null
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  // This namespace belongs to this smoke run. Remove only its checkpoint so the
  // new backend must reconstruct the acknowledged game from its durable events.
  await prisma.roomCheckpoint.deleteMany({ where: { namespace: snapshotKey } })
  server = createRealtimeServer(prisma)
  platform = await installPlatform(server.io, server.store, prisma, redis, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const restartedAddress = server.httpServer.address()
  assert(restartedAddress && typeof restartedAddress !== 'string')
  url = `http://127.0.0.1:${restartedAddress.port}`
  const restoredClients: Socket[] = []
  for (const cookie of cookies.slice(0, 2)) {
    const socket = connect(url, { autoConnect: false, transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
    clients.push(socket)
    const ready = Promise.race([
      once(socket, 'session:ready'),
      once(socket, 'connect_error').then(() => { throw new Error('Restart connection failed') }),
      once(socket, 'disconnect').then(() => { throw new Error('Restart restoration failed') })
    ])
    socket.connect()
    const [session] = await ready
    assert.equal(session.restoredRoomCode, code)
    restoredClients.push(socket)
  }
  for (const socket of restoredClients) {
    const restored = await ack(socket, 'state:sync')
    assert.equal(restored.ok, true)
    assert.equal(restored.result.matchId, match.id)
    assert.deepEqual(restored.result.chessState.moves, moves)
    assert.deepEqual(restored.result.ratingResults.map((item: { before: number; after: number; placementPlayed: number }) => ({
      before: item.before, after: item.after, placementPlayed: item.placementPlayed
    })), ratings)
  }
  assert.deepEqual(await ack(restoredClients[1], 'chess:move', lastAction), lastResponse)
  assert.equal(await prisma.roomEvent.count({ where: { namespace: snapshotKey, actionId: { in: actionIds } } }), eventCount)
  assert.equal(await prisma.chessRatingChange.count({ where: { matchId: match.id } }), 2)
  console.log(
    'Cloud platform PASS: authenticated sockets, Redis quotas, private chat, ranked pairing/ready, checkmate/replay, durable events/checkpoints, backend restart event recovery, reconnect, duplicate retry and Elo exactly once.'
  )
} catch {
  console.error('Cloud platform smoke FAILED. Credentials redacted.')
  process.exitCode = 1
} finally {
  for (const client of clients) client.disconnect()
  await platform?.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  const rooms = server.store.allRooms()
  const roomIds = [...new Set([...createdRoomIds, ...rooms.map(room => room.id!).filter(Boolean)])]
  const matchIds = [...new Set([...createdMatchIds, ...rooms.map(room => room.matchId!).filter(Boolean)])]
  await prisma.chatMessage.deleteMany({ where: { roomId: { in: roomIds } } })
  await prisma.liveRoom.deleteMany({ where: { id: { in: roomIds } } })
  await prisma.ratingChange.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.seasonRating.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.matchRecord.deleteMany({ where: { id: { in: matchIds } } })
  await prisma.notification.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.roomEvent.deleteMany({ where: { namespace: snapshotKey } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace: snapshotKey } })
  if (redis?.isOpen) {
    for (const id of ids)
      for await (const keys of redis.scanIterator({ MATCH: runtimeKey('limit', id, '*'), COUNT: 100 }))
        if (keys.length) await redis.del(keys)
    redis.destroy()
  }
  await prisma.$disconnect()
}
