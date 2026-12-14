import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const server = createRealtimeServer(prisma), snapshotKey = 'xiangqi-race-' + randomUUID()
const users: Socket[] = []
let platform: Awaited<ReturnType<typeof installPlatform>>
const ack = (socket: Socket, event: string, payload: unknown = {}) => socket.timeout(10000).emitWithAck(event, payload)
beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  for (let index = 0; index < 2; index++) {
    const username = 'xqr' + randomUUID().replaceAll('-', '').slice(0, 12)
    const response = await request(server.app).post('/api/auth/register').send({ username, email: username + '@example.test', displayName: 'Cùng tên', password: 'Test-password-long-42' })
    expect(response.status).toBe(200)
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: response.headers['set-cookie'][0].split(';')[0] } })
    await once(socket, 'connect')
    users.push(socket)
  }
}, 20000)
afterAll(async () => {
  vi.restoreAllMocks()
  for (const socket of users) socket.disconnect()
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.$disconnect()
})

describe('Xiangqi queue reservations', () => {
  it('matches casual Xiangqi by both variant and clock and starts with the selected settings', async () => {
    const [a, b] = users
    const rapid = { timeSeconds: 600, increment: 5, turnSeconds: 60 }, custom = { timeSeconds: 420, increment: 3, turnSeconds: 45 }
    expect((await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'HIDDEN', clock: rapid })).result.waiting).toBe(true)
    expect((await ack(b, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'HIDDEN', clock: custom })).result.waiting).toBe(true)
    expect(server.store.getSocketRoomCode(a.id!)).toBeUndefined()
    expect((await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'OPEN', clock: custom })).result.waiting).toBe(true)
    expect(server.store.getSocketRoomCode(b.id!)).toBeUndefined()
    expect((await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'HIDDEN', clock: custom })).ok).toBe(true)
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.id!)!)!
    expect(room.settings).toMatchObject({ mode: 'CASUAL', xiangqiVariant: 'HIDDEN', ...custom })
    const host = users.find(user => user.id === room.hostSocketId)!
    for (const socket of [a, b]) expect((await ack(socket, 'room:xu-accept', { code: room.code, requestId: randomUUID() })).ok).toBe(true)
    expect((await ack(host, 'game:start', { code: room.code })).ok).toBe(true)
    expect(room.xiangqiState).toMatchObject({ variant: 'HIDDEN', remaining: { r: 420000, b: 420000 }, turnSeconds: 45, incrementMs: 3000 })
    room.xiangqiState!.winner = 'DRAW'
    await ack(a, 'room:leave'); await ack(b, 'room:leave')
    expect((await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode: 'RANKED', variant: 'OPEN', clock: custom })).ok).toBe(false)
  })
  it.each(['OPEN', 'HIDDEN'] as const)('creates a %s practice game with the chosen bot and clock', async variant => {
    const [host] = users, clock = { timeSeconds: 180, increment: 2, turnSeconds: 30 }
    expect((await ack(host, 'room:create', { game: 'XIANGQI', name: 'Casual bot clock', nickname: 'Kỳ thủ', visibility: 'PRIVATE', settings: { mode: 'CASUAL', xiangqiVariant: variant, ...clock } })).ok).toBe(true)
    const room = server.store.getRoom(server.store.getSocketRoomCode(host.id!)!)!
    expect((await ack(host, 'room:bot', { code: room.code, elo: 800 })).ok).toBe(true)
    room.players.find(player => player.isBot)!.ready = true
    expect((await ack(host, 'game:start', { code: room.code })).ok).toBe(true)
    expect(room.players.find(player => player.isBot)).toMatchObject({ botElo: 800 })
    expect(room.xiangqiState).toMatchObject({ variant, remaining: { r: 180000, b: 180000 }, turnSeconds: 30, incrementMs: 2000 })
    room.xiangqiState!.winner = 'DRAW'
    await ack(host, 'room:leave')
  })
  it('matches casual chess only with the same chosen clocks and keeps ranked clocks server-controlled', async () => {
    const [a, b] = users
    const rapid = { timeSeconds: 600, increment: 5, turnSeconds: 60 }, custom = { timeSeconds: 420, increment: 3, turnSeconds: 45 }
    expect((await ack(a, 'matchmaking:join', { game: 'CHESS', mode: 'CASUAL', clock: rapid })).result.waiting).toBe(true)
    expect((await ack(b, 'matchmaking:join', { game: 'CHESS', mode: 'CASUAL', clock: custom })).result.waiting).toBe(true)
    expect(server.store.getSocketRoomCode(a.id!)).toBeUndefined()
    await ack(a, 'matchmaking:cancel')
    expect((await ack(a, 'matchmaking:join', { game: 'CHESS', mode: 'CASUAL', clock: custom })).ok).toBe(true)
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.id!)!)!
    expect(room.settings).toMatchObject({ mode: 'CASUAL', ...custom })
    await ack(a, 'room:leave'); await ack(b, 'room:leave')
    expect((await ack(a, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', clock: custom })).ok).toBe(false)
  })
  it('pairs different accounts with the same display name in Casual and Ranked', async () => {
    const [a, b] = users
    for (const mode of ['CASUAL', 'RANKED'] as const) {
      expect((await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode, variant: 'HIDDEN' })).result.waiting).toBe(true)
      expect((await ack(b, 'matchmaking:join', { game: 'XIANGQI', mode, variant: 'HIDDEN' })).ok).toBe(true)
      const room = server.store.getRoom(server.store.getSocketRoomCode(a.id!)!)!
      expect(room.players).toHaveLength(2)
      expect(new Set(room.players.map(player => player.nickname)).size).toBe(2)
      expect(new Set(room.players.map(player => player.accountId)).size).toBe(2)
      if (mode === 'RANKED') {
        expect(room.matchId).toBeUndefined()
        for (const socket of [a, b]) expect(await ack(socket, 'room:ready', { code: room.code, ready: true })).toMatchObject({ ok: true })
        expect(room.xiangqiState?.variant).toBe('HIDDEN')
      }
      await ack(a, 'room:leave')
      await ack(b, 'room:leave')
    }
  })

  it('does not create a Casual room after cancellation while the block check is pending', async () => {
    const [a, b] = users
    let release!: (value: []) => void, entered!: () => void
    const checking = new Promise<void>(resolve => { entered = resolve })
    const blocked = new Promise<[]>(resolve => { release = resolve })
    const lookup = vi.spyOn(prisma.friendship, 'findMany').mockImplementationOnce(() => { entered(); return blocked as never })
    try {
      await ack(a, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'OPEN' })
      const joining = ack(b, 'matchmaking:join', { game: 'XIANGQI', mode: 'CASUAL', variant: 'OPEN' })
      await checking
      expect((await ack(a, 'matchmaking:cancel')).ok).toBe(true)
      release([])
      expect(await joining).toMatchObject({ ok: true, result: { waiting: false, cancelled: true } })
      expect(server.store.getSocketRoomCode(a.id!)).toBeUndefined()
      expect(server.store.getSocketRoomCode(b.id!)).toBeUndefined()
      await ack(b, 'matchmaking:cancel')
    } finally { release([]); lookup.mockRestore() }
  })
})
