import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'

const snapshotKey = 'features-' + randomUUID()
let server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>,
  url = ''
const clients: Socket[] = []
const ack = (socket: Socket, event: string, data: unknown = {}) =>
  socket.timeout(10000).emitWithAck(event, data)
const users: Array<{ id: string; cookie: string; socket: Socket }> = []

async function socketFor(cookie: string) {
  const socket = connect(url, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Cookie: cookie }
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
async function start() {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  url = `http://127.0.0.1:${address.port}`
}
async function restart() {
  await platform.capture()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  server = createRealtimeServer(prisma)
  await start()
  for (const user of users) user.socket = await socketFor(user.cookie)
}
beforeAll(async () => {
  await start()
  for (let i = 0; i < 4; i++) {
    const name = 'f' + randomUUID().replaceAll('-', '').slice(0, 15)
    const response = await request(server.app)
      .post('/api/auth/register')
      .send({
        username: name,
        email: name + '@example.test',
        displayName: 'Player ' + i,
        password: 'Test-password-long-42'
      })
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    users.push({ id: response.body.id, cookie, socket: await socketFor(cookie) })
  }
}, 30000)
afterAll(async () => {
  for (const client of clients) client.disconnect()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.$disconnect()
})

describe('P0–P2 persisted game flows', () => {
  it('applies ranked results once, deduplicates action IDs and protects an active ranked match', async () => {
    const [a, b] = users
    expect((await ack(a.socket, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'BLITZ' })).ok).toBe(true)
    const matched = await ack(b.socket, 'matchmaking:join', { game: 'CHESS', mode: 'RANKED', pool: 'BLITZ' })
    expect(matched.ok).toBe(true)
    const code = matched.result.code
    expect(server.store.getRoom(code)!.matchmakingManaged).toBe(true)
    // Ranked pairings wait up to 15s for both players to accept before the game starts.
    expect(server.store.getRoom(code)!.matchId).toBeUndefined()
    expect((await ack(a.socket, 'room:ready', { code, ready: true })).ok).toBe(true)
    expect(server.store.getRoom(code)!.matchId).toBeUndefined()
    expect((await ack(b.socket, 'room:ready', { code, ready: true })).ok).toBe(true)
    expect(server.store.getRoom(code)!.matchId).toBeTruthy()
    const action = { code, from: 'e2', to: 'e4', clientActionId: randomUUID() }
    await new Promise(resolve => setTimeout(resolve, 3000))
    expect((await ack(a.socket, 'chess:move', action)).ok).toBe(true)
    expect((await ack(a.socket, 'chess:move', action)).ok).toBe(true)
    expect(server.store.getRoom(code)!.chessState!.moves).toEqual(['e4'])
    expect(
      (await ack(a.socket, 'room:moderate', { code, target: b.socket.id, action: 'KICK' })).ok
    ).toBe(false)
    expect((await ack(b.socket, 'match:resign', { code })).ok).toBe(true)
    const room = server.store.getRoom(code)!
    await persistMatch(prisma, room)
    await persistMatch(prisma, room)
    expect(await prisma.chessRatingChange.count({ where: { matchId: room.matchId } })).toBe(2)
    const rating = await prisma.chessRating.findUniqueOrThrow({
      where: { ownerKey_pool: { ownerKey: 'user:' + a.id, pool: 'BLITZ' } }
    })
    expect(rating).toMatchObject({ rating: 832, played: 1, placementPlayed: 1, wins: 1 })
    expect(
      (
        await request(server.app)
          .get('/api/matches/' + room.matchId)
          .set('Cookie', users[2].cookie)
      ).status
    ).toBe(404)
  })

  it('persists reactions, rejects outside access and keeps moderated messages hidden on retry', async () => {
    const [a, b, outsider, moderator] = users
    const code = server.store.getSocketRoomCode(a.socket.id!)!
    const data = { code, text: 'Durable chat', clientMessageId: randomUUID() }
    const sent = await ack(a.socket, 'chat:send', data)
    expect(sent.ok).toBe(true)
    expect((await ack(a.socket, 'chat:send', data)).message.id).toBe(sent.message.id)
    expect(
      (await ack(b.socket, 'chat:react', { code, messageId: sent.message.id, emoji: '👍' })).ok
    ).toBe(true)
    const history = await ack(a.socket, 'chat:history', { code })
    expect(
      history.messages.find((message: { id: string }) => message.id === sent.message.id).reactions
    ).toEqual({ '👍': 1 })
    expect((await ack(outsider.socket, 'chat:history', { code })).ok).toBe(false)
    expect(
      (
        await request(server.app)
          .post('/api/reports')
          .set('Cookie', outsider.cookie)
          .send({ roomCode: code, messageId: sent.message.id, reason: 'Outside report' })
      ).status
    ).toBe(403)
    const report = await request(server.app)
      .post('/api/reports')
      .set('Cookie', b.cookie)
      .send({ roomCode: code, messageId: sent.message.id, reason: 'Test report' })
    expect(report.status).toBe(200)
    expect(report.body.targetId).toBe(a.id)
    await prisma.account.update({ where: { id: moderator.id }, data: { role: 'MODERATOR' } })
    const hide = (body: object) =>
      request(server.app)
        .post('/api/admin/messages/' + sent.message.id + '/hide')
        .set('Cookie', moderator.cookie)
        .send(body)
    // Hiding now requires a reason, and from a report the message must be the reported one.
    expect((await hide({})).status).toBe(400)
    const unrelated = await prisma.report.create({ data: { reporterId: b.id, reason: 'Unrelated report' } })
    expect((await hide({ reason: 'Vi phạm quy tắc chat', reportId: unrelated.id })).status).toBe(400)
    await prisma.report.delete({ where: { id: unrelated.id } })
    expect((await hide({ reason: 'Vi phạm quy tắc chat', reportId: report.body.id })).status).toBe(200)
    const hiddenLog = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'HIDE_CHAT', targetId: sent.message.id }
    })
    expect(hiddenLog.details).toMatchObject({ reason: 'Vi phạm quy tắc chat', reportId: report.body.id })
    expect((await ack(a.socket, 'chat:send', data)).ok).toBe(false)
    expect(
      (await ack(b.socket, 'chat:history', { code })).messages.some(
        (message: { id: string }) => message.id === sent.message.id
      )
    ).toBe(false)
    await platform.capture()
    expect(
      server.store.getRoom(code)!.messages.some((message) => message.id === sent.message.id)
    ).toBe(false)
  })

  it('matches a party together and preserves secret words and ranked round controls', async () => {
    for (const user of users.slice(0, 3)) await ack(user.socket, 'room:leave')
    const [a, b, c] = users
    const party = await request(server.app).post('/api/parties').set('Cookie', a.cookie).send({})
    expect(party.status).toBe(200)
    expect(
      (
        await request(server.app)
          .post('/api/parties/' + party.body.code + '/join')
          .set('Cookie', b.cookie)
          .send({})
      ).status
    ).toBe(200)
    expect(
      (
        await ack(a.socket, 'matchmaking:join', {
          game: 'PICTIONARY',
          mode: 'RANKED',
          partyCode: party.body.code
        })
      ).result.waiting
    ).toBe(true)
    const matched = await ack(c.socket, 'matchmaking:join', { game: 'PICTIONARY', mode: 'RANKED' })
    expect(matched.ok).toBe(true)
    const code = matched.result.code
    expect(server.store.getRoom(code)!.players).toHaveLength(3)
    expect((await ack(a.socket, 'game:start', { code })).ok).toBe(true)
    const drawer = await ack(a.socket, 'state:sync')
    const guesser = await ack(b.socket, 'state:sync')
    expect(guesser).toMatchObject({ ok: true })
    expect(drawer.result.pictionaryState.secretWord).toBeTruthy()
    expect(guesser.result.pictionaryState.secretWord).toBeNull()
    expect((await ack(a.socket, 'round:end', { code })).ok).toBe(false)
    expect(
      (await ack(b.socket, 'chat:send', { code, text: drawer.result.pictionaryState.secretWord }))
        .ok
    ).toBe(false)
    const round = server.store.getRoom(code)!.pictionaryState!.roundIndex
    server.store.getRoom(code)!.pictionaryState!.roundEndsAt = new Date(
      Date.now() - 1
    ).toISOString()
    await expect
      .poll(() => server.store.getRoom(code)!.pictionaryState!.roundIndex, { timeout: 3000 })
      .toBe(round + 1)
  })

  it('restores casual rooms, board and committed chat after backend restart; cancels uncertain ranked games without Elo', async () => {
    const [a, , , d] = users
    const rankedCode = server.store.getSocketRoomCode(a.socket.id!)!
    const rankedMatch = server.store.getRoom(rankedCode)!.matchId!
    await ack(d.socket, 'room:leave')
    const created = await ack(d.socket, 'room:create', {
      name: 'Recover bot game',
      game: 'CARO',
      visibility: 'PRIVATE',
      nickname: 'ignored'
    })
    const code = created.room.code
    expect((await ack(d.socket, 'room:bot', { code, difficulty: 'hard' })).ok).toBe(true)
    server.store.getRoom(code)!.players.find(player => player.isBot)!.ready = true
    expect((await ack(d.socket, 'game:start', { code })).ok).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 3000))
    expect((await ack(d.socket, 'caro:move', { code, row: 7, col: 7 })).ok).toBe(true)
    await expect
      .poll(() => server.store.getRoom(code)!.caroState!.moveCount, { timeout: 5000 })
      .toBe(2)
    const sent = await ack(d.socket, 'chat:send', {
      code,
      text: 'Survives restart',
      clientMessageId: randomUUID()
    })
    expect(sent.ok).toBe(true)
    await restart()
    const restored = await ack(d.socket, 'state:sync')
    expect(restored.result.code).toBe(code)
    expect(restored.result.hostSocketId).toBe(d.socket.id)
    expect(restored.result.caroState.moveCount).toBe(2)
    expect(restored.result.caroState.board[7][7]).toBe('X')
    expect(
      (await ack(d.socket, 'chat:history', { code })).messages.some(
        (message: { id: string }) => message.id === sent.message.id
      )
    ).toBe(true)
    expect(
      (await prisma.matchRecord.findUniqueOrThrow({ where: { id: rankedMatch } })).status
    ).toBe('ABORTED')
    expect(await prisma.ratingChange.count({ where: { matchId: rankedMatch } })).toBe(0)
  }, 20000)
})
