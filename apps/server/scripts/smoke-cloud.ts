import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { io as connect, type Socket } from 'socket.io-client'
import { prisma } from '../src/config/database.config.js'
import { createRealtimeServer } from '../src/realtime/socket.server.js'

const { httpServer, io } = createRealtimeServer(prisma)
const clients: Socket[] = []
const name = 'Cloud smoke ' + randomUUID()
const ack = (socket: Socket, event: string, payload: unknown) => socket.timeout(10_000).emitWithAck(event, payload)
try {
  httpServer.listen(0, '127.0.0.1')
  await once(httpServer, 'listening')
  const address = httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  for (let i = 0; i < 3; i++) {
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, timeout: 10_000 })
    clients.push(socket)
    await Promise.race([once(socket, 'connect'), once(socket, 'connect_error').then(() => { throw new Error('Socket failed') })])
  }
  const [host, guest, outsider] = clients
  const created = await ack(host, 'room:create', { nickname: 'Smoke host', name, game: 'CARO', visibility: 'PRIVATE' })
  assert.equal(created.ok, true)
  const code = created.room.code
  assert.equal((await ack(guest, 'room:join', { nickname: 'Smoke guest', code })).ok, true)
  const payload = { code, text: 'Persistent chat check', clientMessageId: randomUUID() }
  const first = await ack(host, 'chat:send', payload)
  const retry = await ack(host, 'chat:send', payload)
  assert.equal(first.ok, true)
  assert.equal(first.message.id, retry.message.id)
  assert.equal(await prisma.chatMessage.count({ where: { id: first.message.id } }), 1)
  assert.equal((await ack(guest, 'chat:history', { code })).messages.length, 1)
  assert.equal((await ack(outsider, 'chat:history', { code })).ok, false)
  assert.equal((await ack(host, 'chat:send', { ...payload, text: 'Conflicting retry' })).ok, false)
  console.log('Cloud smoke: PostgreSQL chat persistence, retry deduplication, history and room authorization PASS')
} finally {
  for (const client of clients) client.disconnect()
  await new Promise<void>(resolve => io.close(() => resolve()))
  const rooms = await prisma.liveRoom.findMany({ where: { name }, select: { id: true } })
  for (const room of rooms) {
    await prisma.chatMessage.deleteMany({ where: { roomId: room.id } })
    await prisma.liveRoom.delete({ where: { id: room.id } })
  }
  await prisma.$disconnect()
}
