import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const suffix = randomUUID().replaceAll('-', '').slice(0, 10)
const first = request.agent(app),
  second = request.agent(app)
const password = 'Test-long-password-42'
const clients: Socket[] = []
const server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>,
  url = '',
  cookie = '',
  accountId = ''
const ack = (socket: Socket, event: string, payload: unknown) =>
  socket.timeout(5000).emitWithAck(event, payload)
async function socketFor(value: string) {
  const socket = connect(url, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Cookie: value }
  })
  clients.push(socket)
  await Promise.race([
    once(socket, 'connect'),
    once(socket, 'connect_error').then(([error]) => {
      throw error
    })
  ])
  return socket
}

beforeAll(async () => {
  await prisma.runtimeSnapshot.deleteMany()
  platform = await installPlatform(server.io, server.store, prisma, null)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  url = `http://127.0.0.1:${address.port}`
})
afterAll(async () => {
  for (const client of clients) client.disconnect()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  await prisma.$disconnect()
})

describe('Accounts, social and persistent sessions', () => {
  it('registers bcrypt-protected accounts, refuses role injection and invalid authentication', async () => {
    const bad = await first
      .post('/api/auth/register')
      .send({
        username: 'x' + suffix,
        email: suffix + '@example.test',
        displayName: 'Người A',
        password,
        role: 'ADMIN'
      })
    expect(bad.status).toBe(400)
    const registered = await first
      .post('/api/auth/register')
      .send({
        username: 'a' + suffix,
        email: 'a' + suffix + '@example.test',
        displayName: 'Người A',
        password
      })
    expect(registered.status).toBe(200)
    expect(registered.body.role).toBe('PLAYER')
    expect(registered.body.passwordHash).toBeUndefined()
    accountId = registered.body.id
    cookie = registered.headers['set-cookie'][0].split(';')[0]
    expect(registered.headers['set-cookie'][0]).toContain('HttpOnly')
    const stored = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/)
    expect(stored.passwordHash).not.toBe(password)
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ login: 'a' + suffix, password: 'wrong-password' })
      ).status
    ).toBe(401)
    expect((await first.get('/api/admin/stats')).status).toBe(403)
    expect((await request(app).get('/api/me')).status).toBe(401)
  })
  it('requires the recipient to accept friendship requests and enforces block ownership', async () => {
    const registered = await second
      .post('/api/auth/register')
      .send({
        username: 'b' + suffix,
        email: 'b' + suffix + '@example.test',
        displayName: 'Người B',
        password
      })
    expect(registered.status).toBe(200)
    const invitation = await first.post('/api/friends').send({ targetId: registered.body.id })
    expect(invitation.status).toBe(200)
    const id = invitation.body.id
    expect((await first.patch('/api/friends/' + id).send({ action: 'ACCEPT' })).status).toBe(403)
    expect((await second.patch('/api/friends/' + id).send({ action: 'ACCEPT' })).status).toBe(200)
    expect((await second.get('/api/notifications')).body.length).toBeGreaterThan(0)
    expect((await first.patch('/api/friends/' + id).send({ action: 'BLOCK' })).status).toBe(200)
    expect((await second.patch('/api/friends/' + id).send({ action: 'REMOVE' })).status).toBe(403)
  })
  it('restores room membership with a server-issued session and rejects spectator moves', async () => {
    const host = await socketFor(cookie)
    const created = await ack(host, 'room:create', {
      nickname: 'Người A',
      name: 'Persistent room',
      game: 'CHESS',
      visibility: 'PRIVATE'
    })
    expect(created.ok).toBe(true)
    const code = created.room.code
    const secondGuest = await request(app).post('/api/auth/guest')
    const guestCookie = secondGuest.headers['set-cookie'][0].split(';')[0]
    const guest = await socketFor(guestCookie)
    expect((await ack(guest, 'room:join', { nickname: 'Khách', code })).ok).toBe(true)
    for (const socket of [host, guest]) expect((await ack(socket, 'room:xu-accept', { code, requestId: randomUUID() })).ok).toBe(true)
    const started = await ack(host, 'game:start', { code })
    expect(started.ok).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 3000))
    expect((await ack(host, 'chess:move', { code, from: 'e2', to: 'e4' })).ok).toBe(true)
    const originalId = host.id
    host.disconnect()
    const resumed = await socketFor(cookie)
    const restored = await ack(resumed, 'state:sync', {})
    expect(restored.result.code).toBe(code)
    expect(restored.result.chessState.moves).toEqual(['e4'])
    expect(restored.result.hostSocketId).toBe(resumed.id)
    expect(
      restored.result.players.some((player: { socketId: string }) => player.socketId === originalId)
    ).toBe(false)
    const third = await request(app).post('/api/auth/guest')
    const spectator = await socketFor(third.headers['set-cookie'][0].split(';')[0])
    expect(
      (await ack(spectator, 'room:join', { nickname: 'Người xem', code, spectator: true })).ok
    ).toBe(true)
    expect((await ack(spectator, 'chess:move', { code, from: 'e7', to: 'e5' })).ok).toBe(false)
    expect((await ack(spectator, 'room:configure', { code, game: 'CARO', settings: {} })).ok).toBe(
      false
    )
    expect((await ack(guest, 'match:resign', { code })).ok).toBe(true)
    const matches = await first.get('/api/matches')
    expect(
      matches.body.some(
        (match: { id: string }) =>
          match.id === started.chessState?.matchId || match.id === restored.result.matchId
      )
    ).toBe(true)
  })
})
