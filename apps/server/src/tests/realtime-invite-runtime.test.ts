import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const namespace = 'invite-runtime-' + randomUUID()
const server = createRealtimeServer(prisma)
const sockets: Socket[] = []
const users: Array<{ id: string; socket: Socket }> = []
let platform: Awaited<ReturnType<typeof installPlatform>>, url = ''
const ack = (socket: Socket, event: string, payload: unknown = {}) => socket.timeout(10000).emitWithAck(event, payload)
beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  server.httpServer.listen(0, '127.0.0.1'); await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing local listener')
  url = 'http://127.0.0.1:' + address.port
  for (let i = 0; i < 2; i++) {
    const username = 'irt' + randomUUID().replaceAll('-', '').slice(0, 13)
    const response = await request(server.app).post('/api/auth/register').send({ username, email: username + '@example.test', displayName: 'Invite runtime ' + i, password: 'Invite-runtime-long-password-42' })
    expect(response.status).toBe(200)
    const socket = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: response.headers['set-cookie'][0].split(';')[0] } })
    sockets.push(socket); await once(socket, 'connect'); users.push({ id: response.body.id, socket })
  }
  const [lowId, highId] = users.map(user => user.id).sort()
  await prisma.friendship.create({ data: { lowId, highId, requesterId: users[0].id, status: 'ACCEPTED' } })
}, 30000)
afterAll(async () => {
  for (const socket of sockets) socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.roomEvent.deleteMany({ where: { namespace } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  await prisma.$disconnect()
})

describe('Invitation destination command isolation', () => {
  it('stages an accepted invitation in its resolved destination room until its event transaction commits', async () => {
    const created = await ack(users[0].socket, 'room:create', { nickname: 'Host', name: 'Invitation destination', game: 'CARO', visibility: 'PRIVATE' })
    expect(created.ok).toBe(true)
    const code: string = created.room.code
    const invite = await ack(users[0].socket, 'room:invite', { code, targetId: users[1].id })
    expect(invite.ok).toBe(true)
    let entered!: () => void, release!: () => void
    const transactionEntered = new Promise<void>(resolve => { entered = resolve })
    const unblocked = new Promise<void>(resolve => { release = resolve })
    const transaction = prisma.$transaction.bind(prisma)
    const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (operations: Parameters<typeof prisma.$transaction>[0]) => {
      entered(); await unblocked; return transaction(operations as never)
    }) as typeof prisma.$transaction)
    let response: Awaited<ReturnType<typeof ack>>
    try {
      const accepting = ack(users[1].socket, 'room:invite:respond', { inviteId: invite.result.id, action: 'ACCEPT' })
      await transactionEntered
      expect(server.store.getRoom(code)!.players).toHaveLength(1)
      expect(server.store.getSocketRoomCode(users[1].socket.id!)).toBeUndefined()
      expect(server.io.sockets.sockets.get(users[1].socket.id!)!.rooms.has(code)).toBe(false)
      release(); response = await accepting
    } finally { release(); spy.mockRestore() }
    expect(response.ok).toBe(true)
    expect(server.store.getRoom(code)!.players).toHaveLength(2)
    expect(server.store.getSocketRoomCode(users[1].socket.id!)).toBe(code)
    expect(server.io.sockets.sockets.get(users[1].socket.id!)!.rooms.has(code)).toBe(true)
    const event = await prisma.roomEvent.findFirst({ where: { namespace, roomCode: code, actorId: users[1].id, event: 'room:invite:respond' } })
    expect(event).not.toBeNull()
  }, 15000)

  it('resolves room membership after earlier pipelined commands have committed', async () => {
    for (const user of users) expect((await ack(user.socket, 'room:leave')).ok).toBe(true)
    const creating = ack(users[0].socket, 'room:create', { nickname: 'Host', name: 'Pipelined room', game: 'CARO', visibility: 'PRIVATE' })
    const leaving = ack(users[0].socket, 'room:leave')
    const created = await creating
    expect(created.ok).toBe(true)
    expect((await leaving).ok).toBe(true)
    expect(server.store.getRoom(created.room.code)).toBeUndefined()
    expect(server.store.getSocketRoomCode(users[0].socket.id!)).toBeUndefined()
    const deleted = await prisma.roomEvent.findFirst({ where: { namespace, roomCode: created.room.code, event: 'room:leave' } })
    expect(deleted?.delta).toEqual([{ path: [], value: null }])
  })
})
