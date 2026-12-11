import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { prisma } from '../src/config/database.config.js'
import { connectRedis } from '../src/config/redis.config.js'
import { createRealtimeServer } from '../src/realtime/socket.server.js'
import { installPlatform } from '../src/realtime/socket.registry.js'

const snapshotKey = 'smoke-' + randomUUID()
const server = createRealtimeServer(prisma)
const clients: Socket[] = [],
  ids: string[] = []
let redis: Awaited<ReturnType<typeof connectRedis>> | null = null
let platform: Awaited<ReturnType<typeof installPlatform>> | null = null
const ack = (socket: Socket, event: string, input: unknown = {}) =>
  socket.timeout(30000).emitWithAck(event, input)
try {
  redis = await connectRedis()
  platform = await installPlatform(server.io, server.store, prisma, redis, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  assert(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}`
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
  const code = created.room.code
  assert.equal((await ack(opponent, 'room:join', { nickname: 'Cloud check', code })).ok, true)
  const messageInput = { code, text: 'Cloud durable message', clientMessageId: randomUUID() }
  const sent = await ack(host, 'chat:send', messageInput)
  assert.equal(sent.ok, true)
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
  assert.equal(
    (
      await ack(host, 'room:configure', {
        code,
        game: 'CHESS',
        settings: { mode: 'RANKED', timeSeconds: 300 },
      })
    ).ok,
    true
  )
  for (const socket of [host, opponent])
    assert.equal((await ack(socket, 'room:ready', { code, ready: true })).ok, true)
  assert.equal((await ack(host, 'game:start', { code })).ok, true)
  for (const [socket, from, to] of [
    [host, 'f2', 'f3'],
    [opponent, 'e7', 'e5'],
    [host, 'g2', 'g4'],
    [opponent, 'd8', 'h4'],
  ] as const)
    assert.equal(
      (await ack(socket, 'chess:move', { code, from, to, clientActionId: randomUUID() })).ok,
      true
    )
  await platform.capture()
  const match = await prisma.matchRecord.findUniqueOrThrow({
    where: { id: server.store.getRoom(code)!.matchId! },
  })
  assert.equal(match.status, 'FINISHED')
  assert.equal(await prisma.ratingChange.count({ where: { matchId: match.id } }), 2)
  assert.equal(
    (
      await prisma.rating.findUniqueOrThrow({
        where: { accountId_game: { accountId: ids[1], game: 'CHESS' } },
      })
    ).rating,
    1016
  )
  const response = await fetch(url + '/api/matches/' + match.id, {
    headers: { Cookie: cookies[0] },
  })
  assert.equal(response.status, 200)
  assert(
    ((await response.json()) as { finalState: { pgn: string } }).finalState.pgn.includes('Qh4#')
  )
  console.log(
    'Cloud platform PASS: native accounts, authenticated sockets, Redis limits, durable chat/reactions, private access, Chess checkmate/replay and ranked Elo.'
  )
} catch {
  console.error('Cloud platform smoke FAILED. Credentials redacted.')
  process.exitCode = 1
} finally {
  for (const client of clients) client.disconnect()
  await platform?.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  const rooms = server.store.allRooms()
  const roomIds = rooms.map((room) => room.id!).filter(Boolean)
  const matchIds = rooms.map((room) => room.matchId!).filter(Boolean)
  await prisma.chatMessage.deleteMany({ where: { roomId: { in: roomIds } } })
  await prisma.liveRoom.deleteMany({ where: { id: { in: roomIds } } })
  await prisma.ratingChange.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.seasonRating.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.matchRecord.deleteMany({ where: { id: { in: matchIds } } })
  await prisma.notification.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  if (redis?.isOpen) {
    for (const id of ids)
      for await (const keys of redis.scanIterator({ MATCH: `multigame:limit:${id}:*`, COUNT: 100 }))
        if (keys.length) await redis.del(keys)
    redis.destroy()
  }
  await prisma.$disconnect()
}
