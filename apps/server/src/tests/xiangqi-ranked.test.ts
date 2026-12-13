import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { XiangqiMatchmaking } from '../modules/rooms/services/xiangqi-matchmaking.service.js'
import { ensureXiangqiRating } from '../modules/games/services/xiangqi-rating.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import type { QueueEntry } from '../realtime/events/gateway-context.js'

const server = createRealtimeServer(prisma), queued = new Map<string, QueueEntry>(), engines = new XiangqiBots()
const users: Array<{ id: string; cookie: string; socket: Socket }> = []
let platform: Awaited<ReturnType<typeof installPlatform>>, matchmaking: XiangqiMatchmaking
const ack = (socket: Socket, event: string, data: unknown = {}) => socket.timeout(10000).emitWithAck(event, data)
/** Ranked pairings now wait for every human to press ready (15s window) before the game starts. */
async function acceptRanked(room: { code: string; players: Array<{ socketId: string; isBot?: boolean }> }) {
  for (const user of users) {
    if (room.players.some(player => player.socketId === user.socket.id && !player.isBot)) {
      expect((await ack(user.socket, 'room:ready', { code: room.code, ready: true })).ok).toBe(true)
    }
  }
}
beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, 'xiangqi-ranked-' + randomUUID())
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing address')
  for (let i = 0; i < 3; i++) {
    const name = 'xq' + randomUUID().replaceAll('-', '').slice(0, 14)
    const response = await request(server.app).post('/api/auth/register').send({
      username: name, email: name + '@example.test', displayName: 'Xiangqi ' + i, password: 'Test-password-long-42'
    })
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
    await once(socket, 'connect')
    users.push({ id: response.body.id, cookie, socket })
  }
  matchmaking = new XiangqiMatchmaking({ io: server.io, store: server.store, prisma, queued, xiangqiBots: engines,
    publish: () => {}, capture: async () => {} })
}, 30000)
afterAll(async () => {
  matchmaking?.stop(); engines.close()
  for (const user of users) user.socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.$disconnect()
})
const roomFor = (socket: Socket) => server.store.getRoom(server.store.getSocketRoomCode(socket.id!)!)!
async function finishAndLeave(sockets: Socket[]) {
  const room = roomFor(sockets[0])
  if (!room.xiangqiState!.winner) { room.xiangqiState!.winner = 'DRAW'; room.xiangqiState!.reason = 'AGREEMENT' }
  await persistMatch(prisma, room)
  for (const socket of sockets) await ack(socket, 'room:leave')
}

describe('Xiangqi matchmaking, socket privacy and Elo', () => {
  it('does not resurrect cancelled initialization', async () => {
    const joining = matchmaking.join(users[0].id, users[0].socket.id!, 'OPEN')
    queued.delete(users[0].id)
    expect(await joining).toMatchObject({ waiting: false, cancelled: true })
    expect(server.store.getSocketRoomCode(users[0].socket.id!)).toBeUndefined()
  })
  it('isolates variants, prefers humans, uses fixed clocks and commits ratings exactly once', async () => {
    const [a, b, c] = users
    await matchmaking.join(a.id, a.socket.id!, 'OPEN')
    await matchmaking.join(c.id, c.socket.id!, 'HIDDEN')
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
    queued.get(a.id)!.since = Date.now() - 31000
    await matchmaking.join(b.id, b.socket.id!, 'OPEN')
    const room = roomFor(a.socket)
    expect(room.players.every(player => !player.isBot)).toBe(true)
    expect(room.matchId).toBeUndefined()
    expect(room.xiangqiState).toBeFalsy()
    await acceptRanked(room)
    expect(room.matchId).toBeTruthy()
    expect(room.settings).toMatchObject({ xiangqiVariant: 'OPEN', timeSeconds: 1200, increment: 0, turnSeconds: 60 })
    expect(room.xiangqiState!.remaining).toEqual({ r: 1200000, b: 1200000 })
    expect(queued.has(c.id)).toBe(true)
    room.xiangqiState!.winner = room.xiangqiState!.players.r.socketId === a.socket.id ? 'r' : 'b'; room.xiangqiState!.reason = 'RESIGN'
    const snapshot = structuredClone(room)
    await persistMatch(prisma, snapshot)
    await persistMatch(prisma, room)
    expect(room.ratingResults).toEqual(snapshot.ratingResults)
    expect(await ensureXiangqiRating(prisma, a.id, 'OPEN')).toMatchObject({ rating: 832, placementPlayed: 1, played: 1 })
    expect(await ensureXiangqiRating(prisma, a.id, 'HIDDEN')).toMatchObject({ rating: 800, placementPlayed: 0, played: 0 })
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId: room.matchId } })).toBe(2)
    expect((await ack(a.socket, 'room:ready', { code: room.code, ready: true })).ok).toBe(false)
    expect((await ack(a.socket, 'room:bot', { code: room.code, elo: 500 })).ok).toBe(false)
    await finishAndLeave([a.socket, b.socket]); queued.delete(c.id)
  })
  it('enforces public move schemas, spectator rules, private capture identity and reconnect restoration', async () => {
    const [a, b, c] = users
    const created = await ack(a.socket, 'room:create', { nickname: 'Red QA', name: 'Hidden privacy', game: 'XIANGQI', visibility: 'PRIVATE', settings: { xiangqiVariant: 'HIDDEN' } })
    expect(created.ok).toBe(true)
    const room = roomFor(a.socket)
    expect((await ack(b.socket, 'room:join', { nickname: 'Black QA', code: room.code })).ok).toBe(true)
    expect((await ack(c.socket, 'room:join', { nickname: 'Observer QA', code: room.code, spectator: true })).ok).toBe(true)
    for (const user of [a, b]) expect((await ack(user.socket, 'room:xu-accept', { code: room.code, requestId: randomUUID() })).ok).toBe(true)
    expect((await ack(a.socket, 'game:start', { code: room.code })).ok).toBe(true)
    const state = room.xiangqiState!
    const red = state.players.r.socketId === a.socket.id ? a : b, black = red === a ? b : a
    state.startsAt = Date.now() - 10; state.lastTick = Date.now(); state.turnDeadlineAt = Date.now() + 60000
    const id = randomUUID()
    expect((await ack(red.socket, 'xiangqi:move', { code: room.code, from: 'b2', to: 'b9', identity: 'R' })).ok).toBe(false)
    expect((await ack(c.socket, 'xiangqi:move', { code: room.code, from: 'b2', to: 'b9' })).ok).toBe(false)
    expect((await ack(red.socket, 'xiangqi:move', { code: room.code, from: 'b2', to: 'b9', clientActionId: id })).ok).toBe(true)
    expect((await ack(red.socket, 'xiangqi:move', { code: room.code, from: 'b2', to: 'b9', clientActionId: id })).ok).toBe(true)
    expect(room.xiangqiState!.moves).toHaveLength(1)
    const own = (await ack(red.socket, 'state:sync')).result
    expect(own.xiangqiState.captures[0].identity).toBeTruthy()
    expect(own).not.toHaveProperty('xiangqiVault')
    expect(own.xiangqiState.board.filter((piece: { revealed: boolean; identity: string | null } | null) => piece && !piece.revealed).every((piece: { identity: string | null }) => piece.identity === null)).toBe(true)
    for (const user of [black, c]) expect((await ack(user.socket, 'state:sync')).result.xiangqiState.captures[0].identity).toBeNull()
    const identity = own.xiangqiState.captures[0].identity
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing address')
    red.socket.disconnect()
    red.socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: red.cookie } })
    await once(red.socket, 'connect')
    expect((await ack(red.socket, 'state:sync')).result.xiangqiState.captures[0].identity).toBe(identity)
    expect((await ack(c.socket, 'xiangqi:draw', { code: room.code })).ok).toBe(false)
    await ack(a.socket, 'xiangqi:draw', { code: room.code })
    await ack(b.socket, 'xiangqi:draw', { code: room.code })
    expect(room.xiangqiState).toMatchObject({ winner: 'DRAW', reason: 'AGREEMENT' })
    await persistMatch(prisma, room)
    const saved = await prisma.matchRecord.findUniqueOrThrow({ where: { id: room.matchId } })
    const publicState = saved.finalState as { captures: Array<{ identity: string | null }> }
    expect(publicState.captures[0].identity).toBeNull()
    expect(saved.actions).not.toHaveProperty('xiangqiVault')
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId: room.matchId } })).toBe(0)
    for (const user of users) await ack(user.socket, 'room:leave')
  })
  it('routes public ranked queues and keeps profile and leaderboard responses free of internal ownership keys', async () => {
    const [a, b] = users
    await ack(a.socket, 'matchmaking:join', { game: 'XIANGQI', mode: 'RANKED', variant: 'HIDDEN' })
    await ack(b.socket, 'matchmaking:join', { game: 'XIANGQI', mode: 'RANKED', variant: 'HIDDEN' })
    await acceptRanked(roomFor(a.socket))
    expect(roomFor(a.socket).xiangqiState!.variant).toBe('HIDDEN')
    await finishAndLeave([a.socket, b.socket])
    const response = await request(server.app).get('/api/me').set('Cookie', a.cookie)
    expect(response.body.xiangqiRatings).toHaveLength(2)
    expect(response.body.xiangqiRatings).not.toContainEqual(expect.objectContaining({ ownerKey: expect.any(String) }))
    expect((await request(server.app).get('/api/leaderboards?game=XIANGQI&variant=BAD').set('Cookie', a.cookie)).status).toBe(400)
    expect((await request(server.app).get('/api/leaderboards?game=XIANGQI&variant=OPEN').set('Cookie', a.cookie)).status).toBe(200)
  })
  it('waits 15 seconds for bot fallback, uses a player nickname, reserves a bot per game and updates its rating', async () => {
    expect(engines.available('OPEN')).toBe(true)
    const [a, b] = users
    await matchmaking.join(a.id, a.socket.id!, 'OPEN')
    const first = queued.get(a.id)!
    await matchmaking.tick(first.since! + 14999)
    expect(server.store.getSocketRoomCode(a.socket.id!)).toBeUndefined()
    await matchmaking.tick(first.since! + 15000)
    const room = roomFor(a.socket), bot = room.players.find(player => player.isBot)!
    expect(bot.botProfileId).toBeTruthy()
    expect(room.readyDeadlineAt).toBeGreaterThan(Date.now())
    expect(room.matchId).toBeUndefined()
    expect(bot.nickname).not.toMatch(/BOT|Pikafish|AB-JChess/i)
    expect(bot.nickname).not.toBe(room.players.find(player => !player.isBot)!.nickname)
    await matchmaking.join(b.id, b.socket.id!, 'OPEN')
    await matchmaking.tick(queued.get(b.id)!.since! + 15000)
    const other = roomFor(b.socket)
    expect(other.players.find(player => player.isBot)!.botProfileId).not.toBe(bot.botProfileId)
    await acceptRanked(room)
    await acceptRanked(other)
    room.xiangqiState!.winner = room.xiangqiState!.players.r.socketId === a.socket.id ? 'r' : 'b'; room.xiangqiState!.reason = 'RESIGN'
    await persistMatch(prisma, room)
    const changes = await prisma.xiangqiRatingChange.findMany({ where: { matchId: room.matchId } })
    expect(changes).toHaveLength(2)
    const botChange = changes.find(change => change.ownerKey.startsWith('bot:'))!
    expect(botChange.after).toBeLessThan(botChange.before)
    await finishAndLeave([a.socket]); await finishAndLeave([b.socket])
  }, 20000)
})
