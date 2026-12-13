import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { accountEvents } from '../modules/auth/services/auth.service.js'
import { adminBus } from '../infrastructure/messaging/admin.bus.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const namespace = 'boundaries-' + randomUUID()
const server = createRealtimeServer(prisma), sockets: Socket[] = []
const users: Array<{ id: string; cookie: string; socket: Socket }> = []
let platform: Awaited<ReturnType<typeof installPlatform>>, url = ''
const ack = (socket: Socket, event: string, payload: unknown = {}) => socket.timeout(10000).emitWithAck(event, payload)
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
async function socketFor(cookie: string) {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
  sockets.push(socket)
  await once(socket, 'session:ready')
  return socket
}
function blockNextEventCommit() {
  let entered!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  const blocked = new Promise<void>(resolve => { release = resolve })
  const transaction = prisma.$transaction.bind(prisma)
  let consumed = false
  const spy = vi.spyOn(prisma, '$transaction').mockImplementation((async (operations: Parameters<typeof prisma.$transaction>[0]) => {
    if (!consumed && Array.isArray(operations)) { consumed = true; entered(); await blocked }
    return transaction(operations as never)
  }) as typeof prisma.$transaction)
  return { waiting, release, restore: () => spy.mockRestore() }
}
async function room(game: 'CARO' | 'CHESS' = 'CARO') {
  for (const user of users) expect((await ack(user.socket, 'room:leave')).ok).toBe(true)
  const response = await ack(users[0].socket, 'room:create', { nickname: 'Boundary A', name: 'Boundary test', game, visibility: 'PRIVATE' })
  expect(response.ok).toBe(true)
  expect((await ack(users[1].socket, 'room:join', { nickname: 'Boundary B', code: response.room.code })).ok).toBe(true)
  return server.store.getRoom(response.room.code)!
}
beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  server.httpServer.listen(0, '127.0.0.1'); await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing local listener')
  url = 'http://127.0.0.1:' + address.port
  for (let i = 0; i < 2; i++) {
    const response = await request(server.app).post('/api/auth/guest').send({})
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    users.push({ id: response.body.id, cookie, socket: await socketFor(cookie) })
  }
}, 30000)
afterAll(async () => {
  for (const socket of sockets) socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.roomEvent.deleteMany({ where: { namespace } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  await prisma.$disconnect()
})

describe('Lifecycle and moderation durable boundaries', () => {
  it('keeps reconnect membership and session readiness behind the durable commit', async () => {
    const current = await room(), oldSocket = users[0].socket, oldId = oldSocket.id!
    const commit = blockNextEventCommit()
    const replacement = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: users[0].cookie } })
    sockets.push(replacement)
    let ready = false
    replacement.on('session:ready', () => { ready = true })
    const readyEvent = once(replacement, 'session:ready')
    try {
      await commit.waiting
      expect(current.players.some(player => player.socketId === oldId)).toBe(true)
      expect(server.store.getSocketRoomCode(replacement.id!)).toBeUndefined()
      expect(ready).toBe(false)
      let synced = false
      const sync = ack(replacement, 'state:sync').then(value => { synced = true; return value })
      await pause(30); expect(synced).toBe(false)
      commit.release(); await readyEvent
      expect((await sync).result.code).toBe(current.code)
      expect(server.store.getSocketRoomCode(replacement.id!)).toBe(current.code)
      expect(current.players.find(player => player.accountId === users[0].id)?.connected).toBe(true)
      expect(oldSocket.connected).toBe(false)
      users[0].socket = replacement
    } finally { commit.release(); commit.restore() }
  }, 15000)

  it('stages disconnect while another room command owns the room', async () => {
    const current = await room(), departing = users[1].socket, departingId = departing.id!
    const runtime = server.io.sockets.sockets.get(users[0].socket.id!)!.data.roomRuntime
    let release!: () => void, entered!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    const started = new Promise<void>(resolve => { entered = resolve })
    const command = runtime.run({ codes: [current.code], actorId: 'boundary-held', event: 'test:held' }, async () => {
      server.store.getRoom(current.code)!.name = 'Held committed'; entered(); await held
    })
    await started
    departing.disconnect(); await pause(30)
    expect(current.players.find(player => player.socketId === departingId)?.connected).toBe(true)
    release(); await command
    await vi.waitFor(() => expect(current.players.find(player => player.socketId === departingId)?.connected).toBe(false))
    users[1].socket = await socketFor(users[1].cookie)
    expect(current.name).toBe('Held committed')
    expect(current.players.find(player => player.accountId === users[1].id)?.connected).toBe(true)
  })

  it('does not evict or abort a match before the admin event commits', async () => {
    const current = await room('CHESS')
    for (const user of users) expect((await ack(user.socket, 'room:xu-accept', { code: current.code, requestId: randomUUID() })).ok).toBe(true)
    expect((await ack(users[0].socket, 'game:start', { code: current.code })).ok).toBe(true)
    const matchId = current.matchId!, commit = blockNextEventCommit()
    let kicked = false
    users[1].socket.once('room:kicked', () => { kicked = true })
    try {
      const closing = adminBus.publish({ type: 'room:close', code: current.code, reason: 'Boundary regression' })
      await commit.waiting
      expect(server.store.getRoom(current.code)?.players).toHaveLength(2)
      expect((await prisma.matchRecord.findUnique({ where: { id: matchId } }))?.status).not.toBe('ABORTED')
      expect(kicked).toBe(false)
      commit.release(); await closing
      expect(server.store.getRoom(current.code)).toBeUndefined()
      expect(await prisma.matchRecord.findUnique({ where: { id: matchId } })).toMatchObject({ status: 'ABORTED', result: { reason: 'ADMIN_CLOSED' } })
      await vi.waitFor(() => expect(kicked).toBe(true))
    } finally { commit.release(); commit.restore() }
  })

  it('applies hidden-chat removal and notification after the room event commits', async () => {
    const current = await room()
    expect((await ack(users[0].socket, 'chat:send', { code: current.code, text: 'Message to hide' })).ok).toBe(true)
    const message = current.messages.find(item => item.text === 'Message to hide')!, commit = blockNextEventCommit()
    let notified = false
    users[0].socket.once('chat:hidden', () => { notified = true })
    try {
      accountEvents.emit('chat-hidden', { id: message.id, roomId: current.id })
      await commit.waiting
      expect(current.messages.some(item => item.id === message.id)).toBe(true)
      expect(notified).toBe(false)
      commit.release()
      await vi.waitFor(() => expect(current.messages.some(item => item.id === message.id)).toBe(false))
      await vi.waitFor(() => expect(notified).toBe(true))
    } finally { commit.release(); commit.restore() }
  })
})
