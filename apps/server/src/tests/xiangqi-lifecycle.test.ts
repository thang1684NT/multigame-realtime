import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { ensureXiangqiRating } from '../modules/games/services/xiangqi-rating.service.js'

const snapshotKey = 'xiangqi-lifecycle-' + randomUUID()
const users: Array<{ id: string; cookie: string; socket: Socket }> = []
const clients: Socket[] = []
let server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>, url = ''
const ack = (socket: Socket, event: string, payload: unknown = {}) => socket.timeout(10000).emitWithAck(event, payload)
async function socketFor(cookie: string) {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
  clients.push(socket)
  await Promise.race([once(socket, 'connect'), once(socket, 'connect_error').then(([error]) => { throw error })])
  return socket
}
async function start() {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  url = `http://127.0.0.1:${address.port}`
}
async function restart() {
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  server = createRealtimeServer(prisma)
  await start()
  for (const user of users) user.socket = await socketFor(user.cookie)
}
async function create(mode: 'CASUAL' | 'RANKED' = 'CASUAL') {
  const [a, b] = users
  const response = await ack(a.socket, 'room:create', { name: 'Lifecycle', nickname: 'ignored', game: 'XIANGQI', visibility: 'PRIVATE', settings: { xiangqiVariant: 'HIDDEN', mode } })
  expect(response.ok).toBe(true)
  const code = response.room.code
  expect((await ack(b.socket, 'room:join', { code, nickname: 'ignored' })).ok).toBe(true)
  if (mode === 'RANKED') expect((await ack(b.socket, 'room:ready', { code, ready: true })).ok).toBe(true)
  if (mode === 'CASUAL') {
    for (const user of users.slice(0, 2)) {
      await prisma.xuWallet.upsert({ where: { accountId: user.id }, create: { accountId: user.id, balance: 5000 }, update: { balance: 5000 } })
      expect((await ack(user.socket, 'room:xu-accept', { code, requestId: randomUUID() })).ok).toBe(true)
    }
  }
  expect((await ack(a.socket, 'game:start', { code })).ok).toBe(true)
  const room = server.store.getRoom(code)!
  Object.assign(room.xiangqiState!, { startsAt: Date.now() - 1, lastTick: Date.now(), turnDeadlineAt: Date.now() + 60000 })
  return room
}
beforeAll(async () => {
  await start()
  for (let index = 0; index < 3; index++) {
    const username = 'xl' + randomUUID().replaceAll('-', '').slice(0, 14)
    const response = await request(server.app).post('/api/auth/register').send({ username, email: username + '@example.test', displayName: 'Lifecycle ' + index, password: 'Test-password-long-42' })
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    users.push({ id: response.body.id, cookie, socket: await socketFor(cookie) })
  }
}, 30000)
afterAll(async () => {
  vi.restoreAllMocks()
  for (const socket of clients) socket.disconnect()
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.$disconnect()
})

describe('Xiangqi room lifecycle', () => {
  it('restores hidden captures across backend restart, resumes play and starts a clean rematch', async () => {
    const [a, b, observer] = users, room = await create()
    const red = room.xiangqiState!.players.r.socketId === a.socket.id ? a : b, black = red === a ? b : a
    expect((await ack(observer.socket, 'room:join', { code: room.code, nickname: 'ignored', spectator: true })).ok).toBe(true)
    expect((await ack(red.socket, 'xiangqi:move', { code: room.code, from: 'b2', to: 'b9' })).ok).toBe(true)
    const identity = (await ack(red.socket, 'state:sync')).result.xiangqiState.captures[0].identity
    expect(identity).toBeTruthy()
    const previous = room.matchId!
    await restart()
    const restored = (await ack(red.socket, 'state:sync')).result
    expect(restored).not.toHaveProperty('xiangqiVault')
    expect(restored.xiangqiState.captures[0].identity).toBe(identity)
    for (const user of [black, observer]) expect((await ack(user.socket, 'state:sync')).result.xiangqiState.captures[0].identity).toBeNull()
    expect((await ack(black.socket, 'xiangqi:move', { code: room.code, from: 'a6', to: 'a5' })).ok).toBe(true)
    await ack(a.socket, 'xiangqi:draw', { code: room.code })
    await ack(b.socket, 'xiangqi:draw', { code: room.code })
    expect((await ack(a.socket, 'room:ready', { code: room.code, ready: true })).ok).toBe(true)
    for (const user of [a, b]) expect((await ack(user.socket, 'room:xu-accept', { code: room.code, requestId: randomUUID() })).ok).toBe(true)
    expect((await ack(b.socket, 'room:ready', { code: room.code, ready: true })).ok).toBe(true)
    const rematch = (await ack(a.socket, 'state:sync')).result
    expect(rematch.matchId).not.toBe(previous)
    expect(rematch.xiangqiState).toMatchObject({ captures: [], moves: [], remaining: { r: 1200000, b: 1200000 } })
    expect(rematch.xiangqiState.board.filter((piece: { revealed: boolean } | null) => piece && !piece.revealed)).toHaveLength(30)
    const finished = await prisma.matchRecord.findUniqueOrThrow({ where: { id: previous } })
    expect(finished.status).toBe('FINISHED')
    expect(finished.finalState).toMatchObject({ captures: [{ identity: null }] })
    await ack(a.socket, 'room:leave')
    const left = await prisma.matchRecord.findUniqueOrThrow({ where: { id: rematch.matchId } })
    expect(left.result).toMatchObject({ reason: 'LEFT_ROOM', draw: false, winners: [b.socket.id] })
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId: rematch.matchId } })).toBe(0)
    for (const user of [b, observer]) await ack(user.socket, 'room:leave')
  }, 20000)

  it('aborts unfinished Ranked after restart without changing either variant rating', async () => {
    const [a, b] = users, room = await create('RANKED'), matchId = room.matchId!
    const before = await ensureXiangqiRating(prisma, a.id, 'HIDDEN')
    const red = room.xiangqiState!.players.r.socketId === a.socket.id ? a : b
    expect((await ack(red.socket, 'xiangqi:move', { code: room.code, from: 'a3', to: 'a4' })).ok).toBe(true)
    await restart()
    const restored = (await ack(a.socket, 'state:sync')).result
    expect(restored).toMatchObject({ status: 'WAITING', xiangqiState: null })
    expect(restored.matchId).toBeUndefined()
    expect((await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })).result).toMatchObject({ reason: 'SERVER_RESTART' })
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId } })).toBe(0)
    expect(await ensureXiangqiRating(prisma, a.id, 'HIDDEN')).toMatchObject({ rating: before.rating, played: before.played })
    expect(await ensureXiangqiRating(prisma, a.id, 'OPEN')).toMatchObject({ rating: 800, played: 0 })
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
  }, 20000)

  it('records a disconnect loss and Elo once when the reconnect grace expires', async () => {
    const [a, b] = users, room = await create('RANKED'), matchId = room.matchId!
    const before = await ensureXiangqiRating(prisma, a.id, 'HIDDEN')
    // Isolate the disconnect grace: a 60s per-turn deadline would expire before
    // the mocked +61s time and correctly produce TURN_TIMEOUT instead.
    room.xiangqiState!.turnDeadlineAt = undefined
    room.xiangqiState!.turnSeconds = 0
    const cutoff = Date.now() + 61000
    a.socket.disconnect()
    await expect.poll(() => room.players[0].connected).toBe(false)
    const now = vi.spyOn(Date, 'now').mockReturnValue(cutoff)
    try {
      await expect.poll(async () => (await prisma.matchRecord.findUnique({ where: { id: matchId } }))?.status, { timeout: 5000 }).toBe('FINISHED')
    } finally { now.mockRestore() }
    const saved = await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })
    expect(saved.result).toMatchObject({ reason: 'DISCONNECT', draw: false, winners: [b.socket.id] })
    expect(await prisma.xiangqiRatingChange.count({ where: { matchId } })).toBe(2)
    expect((await ensureXiangqiRating(prisma, a.id, 'HIDDEN')).rating).toBeLessThan(before.rating)
    a.socket = await socketFor(a.cookie)
    await ack(b.socket, 'room:leave')
  }, 10000)

  it('limits move and draw floods without Redis and rejects untrusted hidden identities', async () => {
    const [a, b] = users, room = await create()
    // Isolate this quota window from earlier lifecycle draws. Reconnect must no
    // longer reset account/event quota (covered in realtime-session-quota).
    const { accountPacketLimiter } = await import('../realtime/packet-quotas.js')
    accountPacketLimiter.clearSocket(a.id)
    const code = room.code
    expect((await ack(a.socket, 'xiangqi:move', { code, from: 'a3', to: 'a4', identity: 'R' })).ok).toBe(false)
    const responses = await Promise.all(Array.from({ length: 30 }, () => ack(a.socket, 'xiangqi:move', { code, from: 'a0', to: 'a0' })))
    expect(responses.some(response => !response.ok && /quá nhanh/.test(response.error))).toBe(true)
    expect(room.xiangqiState!.moves).toHaveLength(0)
    for (let index = 0; index < 6; index++) expect((await ack(a.socket, 'xiangqi:draw', { code })).ok).toBe(true)
    expect(await ack(a.socket, 'xiangqi:draw', { code })).toMatchObject({ ok: false, error: expect.stringMatching(/quá nhanh/) })
    for (const user of [a, b]) await ack(user.socket, 'room:leave')
  })
})
