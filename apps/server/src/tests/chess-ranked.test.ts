import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import { ensureChessRating } from '../modules/games/services/chess-rating.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import type { QueueEntry } from '../realtime/events/gateway-context.js'

const server = createRealtimeServer(prisma), queued = new Map<string, QueueEntry>(), engine = new StockfishService()
const users: Array<{ id: string; cookie: string; socket: Socket }> = []
let platform: Awaited<ReturnType<typeof installPlatform>>, matchmaking: ChessMatchmaking
const ack = (socket: Socket, event: string, data: unknown = {}) => socket.timeout(10000).emitWithAck(event, data)
beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, 'chess-ranked-' + randomUUID())
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing address')
  for (let i = 0; i < 3; i++) {
    const name = 'ch' + randomUUID().replaceAll('-', '').slice(0, 14)
    const response = await request(server.app).post('/api/auth/register').send({
      username: name, email: name + '@example.test', displayName: 'Chess ' + i, password: 'Test-password-long-42'
    })
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
    await once(socket, 'connect')
    users.push({ id: response.body.id, cookie, socket })
  }
  matchmaking = new ChessMatchmaking({ io: server.io, store: server.store, prisma, queued, stockfish: engine,
    publish: () => {}, capture: async () => {} })
}, 30000)
afterAll(async () => {
  matchmaking.stop(); engine.close()
  for (const user of users) user.socket.disconnect()
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.$disconnect()
})

describe('Chess rated matchmaking and persistence', () => {
  it('does not resurrect a queue cancelled while rating initialization is pending', async () => {
    const a = users[0]
    const joining = matchmaking.join(a.id, a.socket.id!, 'BLITZ')
    queued.delete(a.id)
    expect(await joining).toMatchObject({ waiting: false, cancelled: true })
    expect(queued.has(a.id)).toBe(false)
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
  })
  it('prefers a real opponent, isolates pools and commits both ratings exactly once', async () => {
    const [a, b, c] = users
    await matchmaking.join(a.id, a.socket.id!, 'BLITZ')
    await matchmaking.join(c.id, c.socket.id!, 'RAPID')
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
    await matchmaking.join(b.id, b.socket.id!, 'BLITZ')
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    expect(room.players.every(player => !player.isBot)).toBe(true)
    expect(room.settings?.chessPool).toBe('BLITZ')
    expect(room.chessState?.remaining.w).toBe(180000)
    expect(room.chessState?.incrementMs).toBe(2000)
    expect(room.chessState?.turnDeadlineAt).toBeUndefined()
    expect(queued.has(c.id)).toBe(true)
    room.chessState!.winner = 'w'; room.chessState!.reason = 'RESIGN'
    await persistMatch(prisma, room)
    await persistMatch(prisma, room)
    const rating = await ensureChessRating(prisma, a.id, 'BLITZ')
    expect(rating).toMatchObject({ rating: 832, placementPlayed: 1, played: 1 })
    expect((await ensureChessRating(prisma, a.id, 'RAPID')).rating).toBe(800)
    expect(await prisma.chessRatingChange.count({ where: { matchId: room.matchId } })).toBe(2)
    expect((await ack(a.socket, 'room:ready', { code: room.code, ready: true })).ok).toBe(false)
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
    queued.delete(c.id)
  })
  it('selects an eligible human even after the 30-second bot threshold', async () => {
    const [a, b] = users
    await matchmaking.join(a.id, a.socket.id!, 'BLITZ')
    queued.get(a.id)!.since = Date.now() - 31000
    await matchmaking.join(b.id, b.socket.id!, 'BLITZ')
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    expect(room.players.every(player => !player.isBot)).toBe(true)
    room.chessState!.winner = 'DRAW'
    await persistMatch(prisma, room)
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
  })
  it('restores Elo deltas to the live room after a snapshot commits first', async () => {
    const [a, b] = users
    await matchmaking.join(a.id, a.socket.id!, 'BLITZ')
    await matchmaking.join(b.id, b.socket.id!, 'BLITZ')
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    room.chessState!.winner = 'DRAW'
    const snapshot = structuredClone(room)
    await persistMatch(prisma, snapshot)
    await persistMatch(prisma, room)
    expect(room.ratingResults).toEqual(snapshot.ratingResults)
    expect(room.ratingResults).toHaveLength(2)
    expect(await prisma.chessRatingChange.count({ where: { matchId: room.matchId } })).toBe(2)
    expect((await ack(a.socket, 'game:start', { code: room.code })).ok).toBe(false)
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
  })
  it('keeps blocked players apart while matching an eligible human before a bot', async () => {
    const [a, b, c] = users
    const [lowId, highId] = [a.id, b.id].sort()
    const block = await prisma.friendship.create({ data: { lowId, highId, status: 'BLOCKED', requesterId: a.id } })
    try {
      await matchmaking.join(a.id, a.socket.id!, 'RAPID')
      queued.get(a.id)!.since = Date.now() - 31000
      await matchmaking.join(b.id, b.socket.id!, 'RAPID')
      // The older player can receive a bot; the blocked player must never join that room.
      const code = server.store.getSocketRoomCode(a.socket.id!)
      if (code) {
        const room = server.store.getRoom(code)!
        expect(room.players.some(player => player.accountId === b.id)).toBe(false)
        room.chessState!.winner = 'DRAW'
        await persistMatch(prisma, room)
        await ack(a.socket, 'room:leave')
      }
      await matchmaking.join(c.id, c.socket.id!, 'RAPID')
      const room = server.store.getRoom(server.store.getSocketRoomCode(b.socket.id!)!)!
      expect(room.players.every(player => !player.isBot)).toBe(true)
      expect(room.players.map(player => player.accountId).sort()).toEqual([b.id, c.id].sort())
      room.chessState!.winner = 'DRAW'
      await persistMatch(prisma, room)
      for (const user of [b, c]) await ack(user.socket, 'room:leave')
    } finally {
      queued.clear()
      await prisma.friendship.delete({ where: { id: block.id } })
    }
  })
  it('waits 30 seconds before a bot, prevents cancelled requests and updates bot Elo', async () => {
    const a = users[0]
    await matchmaking.join(a.id, a.socket.id!, 'LONG')
    const entry = queued.get(a.id)!
    await matchmaking.tick(entry.since! + 29999)
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
    queued.delete(a.id)
    await matchmaking.tick(entry.since! + 30001)
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
    await matchmaking.join(a.id, a.socket.id!, 'LONG')
    await matchmaking.tick(queued.get(a.id)!.since! + 30001)
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    const bot = room.players.find(player => player.isBot)!
    expect(bot.botProfileId).toBeTruthy()
    expect(room.settings?.chessPool).toBe('LONG')
    expect(room.chessState?.remaining.w).toBe(1200000)
    room.chessState!.winner = 'w'; room.chessState!.reason = 'RESIGN'
    await persistMatch(prisma, room)
    const changes = await prisma.chessRatingChange.findMany({ where: { matchId: room.matchId } })
    expect(changes).toHaveLength(2)
    expect(changes.find(change => change.ownerKey.startsWith('bot:'))!.after).toBeLessThan(changes.find(change => change.ownerKey.startsWith('bot:'))!.before)
    expect((await ensureChessRating(prisma, a.id, 'LONG')).placementPlayed).toBe(1)
    await ack(a.socket, 'room:leave')
  }, 20000)
  it('routes the public queue through Elo pools and validates bot creation', async () => {
    const [a, b] = users
    expect((await ack(a.socket, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'RAPID' })).ok).toBe(true)
    expect((await ack(b.socket, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'RAPID' })).ok).toBe(true)
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    expect(room.settings?.chessPool).toBe('RAPID')
    expect((await ack(a.socket, 'room:bot', { code: room.code, elo: 500 })).ok).toBe(false)
    room.chessState!.winner = 'DRAW'
    await persistMatch(prisma, room)
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
    const response = await request(server.app).get('/api/me').set('Cookie', a.cookie)
    expect(response.body.chessRatings).toHaveLength(3)
    expect(response.body.chessRatings.some((rating: { ownerKey?: string }) => rating.ownerKey)).toBe(false)
    expect((await request(server.app).get('/api/leaderboards?game=CHESS&pool=INVALID').set('Cookie', a.cookie)).status).toBe(400)
  })
  it('accepts a ranked room preset and rejects mass-assigned matchmaking flags', async () => {
    const a = users[0]
    const created = await ack(a.socket, 'room:create', { nickname: 'Chess QA', name: 'Preset validation',
      game: 'CHESS', visibility: 'PRIVATE', settings: { mode: 'RANKED', chessPool: 'LONG' } })
    expect(created.ok).toBe(true)
    const room = server.store.getRoom(server.store.getSocketRoomCode(a.socket.id!)!)!
    expect(room.settings?.chessPool).toBe('LONG')
    expect(room.matchmakingManaged).toBeUndefined()
    await ack(a.socket, 'room:leave')
    const rejected = await ack(a.socket, 'room:create', { nickname: 'Chess QA', name: 'Invalid flag',
      game: 'CHESS', visibility: 'PRIVATE', settings: { mode: 'RANKED', chessPool: 'LONG', matchmakingManaged: true } })
    expect(rejected.ok).toBe(false)
  })
  it('rate limits repeated matchmaking requests while allowing cancellation', async () => {
    const c = users[2]
    const input = { game: 'CHESS', mode: 'RANKED', pool: 'LONG' }
    expect((await ack(c.socket, 'matchmaking:join', input)).ok).toBe(true)
    let response
    for (let i = 0; i < 10; i++) response = await ack(c.socket, 'matchmaking:join', input)
    expect(response).toMatchObject({ ok: false, error: 'Tìm trận quá nhanh, vui lòng chờ.' })
    expect((await ack(c.socket, 'matchmaking:cancel')).ok).toBe(true)
  })
})
