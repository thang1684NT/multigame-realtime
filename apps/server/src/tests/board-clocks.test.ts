import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const server = createRealtimeServer(prisma), snapshotKey = 'board-clocks-' + randomUUID()
const clients: Socket[] = []
let platform: Awaited<ReturnType<typeof installPlatform>>
const ack = (socket: Socket, event: string, payload: unknown = {}) => socket.timeout(10000).emitWithAck(event, payload)
// Casual PvP rooms must escrow Xu before the host can start.
const acceptXu = async (sockets: Socket[], code: string) => {
  for (const socket of sockets) expect(await ack(socket, 'room:xu-accept', { code, requestId: randomUUID() })).toMatchObject({ ok: true })
}

beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  for (let index = 0; index < 2; index++) {
    const response = await request(server.app).post('/api/auth/guest').send({})
    expect(response.status).toBe(200)
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: response.headers['set-cookie'][0].split(';')[0] } })
    await once(socket, 'connect')
    clients.push(socket)
  }
})

afterAll(async () => {
  clients.forEach(socket => socket.disconnect())
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.$disconnect()
})

describe.each(['CHESS', 'XIANGQI'] as const)('%s clock payloads over real sockets', game => {
  it('separates unlimited turns from the system clock in the queue and keeps the match unranked', async () => {
    const [a, b] = clients
    const unlimited = { timeSeconds: 1200, increment: 0, turnSeconds: 0 }
    const system = { ...unlimited, turnSeconds: 60 }
    expect(await ack(a, 'matchmaking:join', { game, mode: 'CASUAL', clock: unlimited })).toMatchObject({ ok: true, result: { waiting: true } })
    expect(await ack(b, 'matchmaking:join', { game, mode: 'CASUAL', clock: system })).toMatchObject({ ok: true, result: { waiting: true } })
    expect(server.store.getSocketRoomCode(a.id!)).toBeUndefined()
    expect(await ack(b, 'matchmaking:join', { game, mode: 'CASUAL', clock: unlimited })).toMatchObject({ ok: true, result: { waiting: false } })
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.id!)!)!
    expect(room.settings).toMatchObject({ mode: 'CASUAL', ...unlimited })
    await acceptXu([a, b], room.code)
    expect(await ack(a, 'game:start', { code: room.code })).toMatchObject({ ok: true })
    expect((room.chessState ?? room.xiangqiState)!.turnDeadlineAt).toBeUndefined()
    const matchId = room.matchId!
    expect(await ack(b, 'match:resign', { code: room.code })).toMatchObject({ ok: true })
    expect(await prisma.chessRatingChange.count({ where: { matchId } })).toBe(0)
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId } })).toBe(0)
    await ack(a, 'room:leave')
    await ack(b, 'room:leave')
  })

  it('creates and configures standard and custom clocks with no per-move cap', async () => {
    const [a] = clients
    const created = await ack(a, 'room:create', { game, name: 'Cờ tiêu chuẩn', nickname: 'Kỳ thủ', visibility: 'PRIVATE', settings: { timeSeconds: 3600, increment: 30, turnSeconds: 0 } })
    expect(created).toMatchObject({ ok: true })
    const code = created.room.code
    expect(created.room.settings).toMatchObject({ timeSeconds: 3600, increment: 30, turnSeconds: 0 })
    expect(await ack(a, 'room:configure', { code, game, settings: { timeSeconds: 5400, increment: 5, turnSeconds: 0 } })).toMatchObject({ ok: true })
    expect(server.store.getRoom(code)!.settings).toMatchObject({ timeSeconds: 5400, increment: 5, turnSeconds: 0 })
    expect(await ack(a, 'room:configure', { code, game, settings: { timeSeconds: 1200, increment: 0, turnSeconds: 60 } })).toMatchObject({ ok: true })
    expect(server.store.getRoom(code)!.settings).toMatchObject({ timeSeconds: 1200, increment: 0, turnSeconds: 60 })
    await ack(a, 'room:leave')
  })
})
