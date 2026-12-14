import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { VirtualConfig, VirtualDashboard, VirtualProfile, VirtualRoomInput, VirtualRoomRow } from '@multigame/contracts/admin'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { io as connect, type Socket } from 'socket.io-client'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { CONFIG_KEY } from '../modules/rooms/services/virtual-config.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { createRealtimeServer } from '../realtime/socket.server.js'

if (!process.env.DATABASE_URL?.startsWith('file:')) throw new Error('Virtual room tests require SQLite')

const url = '/api/admin/virtual-rooms'
const configWhere = { key: CONFIG_KEY }
const accountIds: string[] = []
const roomIds = new Set<string>()
let server: ReturnType<typeof createRealtimeServer>
let platform: Awaited<ReturnType<typeof installPlatform>> | undefined
let namespace: string, socket: Socket | undefined

async function user(role: 'ADMIN' | 'MODERATOR' | 'PLAYER') {
  const token = randomBytes(32).toString('hex')
  const { id } = await prisma.account.create({ data: {
    username: 'vr_' + randomUUID().slice(0, 8), displayName: 'QA ' + role, role, isGuest: false,
    sessions: { create: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3600000) } }
  } })
  accountIds.push(id)
  return { id, token }
}
type User = Awaited<ReturnType<typeof user>>
let admin: User, moderator: User, player: User

beforeAll(async () => {
  vi.stubEnv('VIRTUAL_ROOMS_PER_GAME', '0')
  vi.stubEnv('VIRTUAL_BOT_ROOMS_PER_GAME', '0')
  const saved = await prisma.platformConfig.findUnique({ where: configWhere })
  ;[moderator, player] = await Promise.all([user('MODERATOR'), user('PLAYER')])
  return async () => {
    if (!saved) await prisma.platformConfig.deleteMany({ where: configWhere })
    else {
      const data = { value: saved.value!, updatedAt: saved.updatedAt }
      await prisma.platformConfig.upsert({ where: configWhere, create: { ...configWhere, ...data }, update: data })
    }
  }
})

beforeEach(async () => {
  namespace = 'admin-virtual-' + randomUUID()
  server = createRealtimeServer(prisma)
  admin = await user('ADMIN')
  await prisma.platformConfig.deleteMany({ where: configWhere })
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
})

afterEach(async () => {
  socket?.disconnect()
  socket = undefined
  try {
    await platform?.stop()
  } finally {
    platform = undefined
    await new Promise<void>(resolve => server.io.close(() => resolve()))
    for (const room of server.store.allRooms()) if (room.id) roomIds.add(room.id)
    await prisma.roomEvent.deleteMany({ where: { namespace } })
    await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
    await prisma.runtimeSnapshot.deleteMany({ where: { id: namespace } })
  }
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await prisma.chatMessage.deleteMany({ where: { roomId: { in: [...roomIds] } } })
  await prisma.liveRoom.deleteMany({ where: { id: { in: [...roomIds] } } })
  await prisma.auditLog.deleteMany({ where: { actorId: { in: accountIds } } })
  await prisma.account.deleteMany({ where: { id: { in: accountIds } } })
})

const api = (method: 'get' | 'post' | 'put' | 'patch', path = '', actor = admin) =>
  request(server.app)[method](url + path).auth(actor.token, { type: 'bearer' })
const save = (config: VirtualConfig) => api('put', '/config').send(config)
const ref = ({ code, id }: VirtualRoomRow) => ({ code, id })
async function dashboard(): Promise<VirtualDashboard> {
  const { body } = await api('get').expect(200)
  const data: VirtualDashboard = body
  for (const room of data.rooms) roomIds.add(room.id)
  return data
}

async function create(input: VirtualRoomInput) {
  await api('post').send(input).expect(200, { ok: true })
  const { rooms } = await dashboard()
  expect(rooms).toHaveLength(1)
  return rooms[0]
}

describe('admin virtual rooms', () => {
  it('reserves the dashboard and all four writes for an admin', async () => {
    await request(server.app).get(url).expect(401)
    const room = await create({ game: 'CHESS', name: 'Admin table' })
    const { config } = await dashboard()
    for (const actor of [moderator, player]) {
      await api('get', '', actor).expect(403)
      await api('put', '/config', actor).send(config).expect(403)
      await api('post', '', actor).send({ game: 'CHESS' }).expect(403)
      await api('patch', '/' + room.code, actor).send({ id: room.id, game: 'CHESS', name: 'Renamed' }).expect(403)
      await api('post', '/retire', actor).send({ rooms: [ref(room)] }).expect(403)
    }
    expect(await dashboard()).toMatchObject({ config, rooms: [room] })
  })

  it('rejects invalid bounds, zero weight groups and unknown fields without applying partial changes', async () => {
    const room = await create({ game: 'CHESS', name: 'Validation' })
    const { config } = await dashboard()
    const chess = config.games.CHESS
    await api('put', '/config').send({ ...config, unexpected: true }).expect(400)
    for (const invalid of [
      { unexpected: true }, { waiting: 51 }, { minMinutes: 30, maxMinutes: 10 },
      { clocks: { ...chess.clocks, CUSTOM: 10 } }, { clocks: { BULLET: 0, BLITZ: 0, RAPID: 0, STANDARD: 0 } }
    ]) {
      await api('put', '/config').send({ ...config, games: { ...config.games, CHESS: { ...chess, ...invalid } } }).expect(400)
    }
    for (const invalid of [{ count: 11 }, { minutes: 4 }, { game: 'PICTIONARY' }, { manual: false }]) {
      await api('post').send({ game: 'CHESS', ...invalid }).expect(400)
    }
    await api('patch', '/' + room.code).send({ game: 'CHESS', id: room.id, count: 2 }).expect(400)
    await api('post', '/retire').send({ rooms: [{ ...ref(room), force: true }] }).expect(400)
    expect(await dashboard()).toMatchObject({ config, rooms: [room] })
  })

  it('scales a running server from zero to two and back, rejecting a stale config revision', async () => {
    const initial = await dashboard()
    expect(initial.rooms).toEqual([])
    expect(initial.targets.CHESS.waiting).toBe(0)
    const config = structuredClone(initial.config)
    Object.assign(config.games.CHESS, {
      waiting: 2, exhibition: 0, adaptive: false, limit: 4,
      clocks: { BULLET: 0, BLITZ: 100, RAPID: 0, STANDARD: 0 }
    })
    await save(config).expect(200, { ok: true })
    await expect.poll(async () => (await dashboard()).rooms.length, { timeout: 5000 }).toBe(2)
    const active = await dashboard()
    expect(active.config.revision).toBeGreaterThan(initial.config.revision)
    expect(active.config.games.CHESS).toEqual(config.games.CHESS)
    expect(active.targets.CHESS).toEqual({ waiting: 2, exhibition: 0 })
    for (const room of active.rooms) {
      expect(room).toMatchObject({ game: 'CHESS', manual: false, status: 'WAITING', botVsBot: false, clock: 'BLITZ' })
      expect(server.store.getRoom(room.code)?.id).toBe(room.id)
    }
    await save(initial.config).expect(409)
    expect(await dashboard()).toMatchObject({ config: active.config, rooms: active.rooms })
    expect((await prisma.platformConfig.findUniqueOrThrow({ where: configWhere })).value).toEqual(active.config)
    expect(await prisma.auditLog.count({ where: { actorId: admin.id, action: 'VIRTUAL_CONFIG_UPDATE' } })).toBe(1)
    await save({ ...initial.config, revision: active.config.revision }).expect(200, { ok: true })
    await expect.poll(async () => (await dashboard()).rooms, { timeout: 5000 }).toEqual([])
    expect((await dashboard()).targets.CHESS.waiting).toBe(0)
    for (const room of active.rooms) expect(server.store.getRoom(room.code)).toBeUndefined()
  }, 15000)

  it('applies a manual profile, clock and stake, edits the empty table and retires it by identity', async () => {
    const { config, presets } = await dashboard()
    const [xuStake] = presets
    expect(xuStake).toBeGreaterThan(0)
    const profile: VirtualProfile = { id: randomUUID(), game: 'XIANGQI', name: 'Kỳ thủ An', elo: 1750, enabled: true }
    await save({ ...config, profiles: [profile] }).expect(200, { ok: true })
    const before = Date.now()
    const room = await create({
      game: 'XIANGQI', name: 'Giao lưu', profileId: profile.id, clock: 'BULLET', variant: 'HIDDEN',
      minutes: 15, allowSpectators: false, xuStake
    })
    expect(room).toMatchObject({
      name: 'Giao lưu', game: 'XIANGQI', manual: true, editable: true, botVsBot: false, humans: 0, bots: 1,
      nickname: profile.name, elo: profile.elo, profileId: profile.id, clock: 'BULLET', variant: 'HIDDEN',
      allowSpectators: false, xuStake
    })
    expect(room.expiresAt).toBeGreaterThanOrEqual(before + 15 * 60000)
    expect(room.expiresAt).toBeLessThanOrEqual(Date.now() + 15 * 60000)
    const { seconds, increment, turnSeconds } = CASUAL_CLOCKS.BULLET
    expect(server.store.getRoom(room.code)?.settings).toMatchObject({
      mode: 'CASUAL', timeSeconds: seconds, increment, turnSeconds, xiangqiVariant: 'HIDDEN', allowSpectators: false, xuStake
    })
    const edit: VirtualRoomInput = {
      game: 'XIANGQI', name: 'Tập luyện', variant: 'OPEN', clock: 'RAPID', allowSpectators: true, xuStake: 0
    }
    await api('patch', '/' + room.code).send({ ...edit, id: room.id }).expect(200, { ok: true })
    const [updated] = (await dashboard()).rooms
    expect(updated).toMatchObject({ ...edit, code: room.code, manual: true })
    const settings = server.store.getRoom(updated.code)?.settings
    expect(settings).toMatchObject({ botPractice: true, xiangqiVariant: 'OPEN', allowSpectators: true })
    expect(settings?.xuStake).toBeUndefined()
    await api('post', '/retire').send({ rooms: [ref(updated)] }).expect(200, { ok: true })
    await expect.poll(async () => (await dashboard()).rooms, { timeout: 5000 }).toEqual([])
    expect(server.store.getRoom(updated.code)).toBeUndefined()
  }, 10000)

  it('rejects stale room identities without editing or partially retiring a batch', async () => {
    await api('post').send({ game: 'CHESS', count: 2, xuStake: 0 }).expect(200, { ok: true })
    const { rooms } = await dashboard()
    expect(rooms).toHaveLength(2)
    const [first, second] = rooms
    const stale = { code: second.code, id: first.id }
    await api('patch', '/' + stale.code).send({ id: stale.id, game: 'CHESS', name: 'Renamed' }).expect(404)
    await api('post', '/retire').send({ rooms: [ref(first), stale] }).expect(404)
    expect((await dashboard()).rooms).toEqual(rooms)
    await api('post', '/retire').send({ rooms: rooms.map(ref) }).expect(200, { ok: true })
    expect((await dashboard()).rooms).toEqual([])
  })

  it('admits a player with zero Xu to practice and protects their seat during edits and retirement', async () => {
    const room = await create({ game: 'CHESS', name: 'Free table', xuStake: 0, clock: 'BLITZ' })
    await prisma.xuWallet.create({ data: { accountId: player.id, balance: 0 } })
    server.httpServer.listen(0, '127.0.0.1')
    await once(server.httpServer, 'listening')
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing test listener')
    socket = connect('http://127.0.0.1:' + address.port, {
      transports: ['websocket'], reconnection: false, auth: { token: player.token }
    })
    const playerSocket = socket
    await new Promise<void>(resolve => playerSocket.once('session:ready', () => resolve()))
    const terms = await socket.timeout(5000).emitWithAck('room:join-terms', { code: room.code })
    expect(terms).toMatchObject({ ok: true, result: { virtualRoom: true, roomId: room.id, game: 'CHESS', botPractice: true, xuStake: 0 } })
    const joined = await socket.timeout(5000).emitWithAck('room:join', {
      code: room.code, nickname: 'Practice', confirmedTerms: terms.result
    })
    expect(joined).toMatchObject({ ok: true, room: { code: room.code, settings: { botPractice: true } } })
    expect(await prisma.matchStake.count({ where: { playerAId: player.id } })).toBe(0)
    expect(await dashboard()).toMatchObject({ rooms: [{ id: room.id, humans: 1, players: 2, editable: false }] })
    await api('patch', '/' + room.code).send({ id: room.id, game: 'CHESS', name: 'Renamed', xuStake: 0 }).expect(409)
    expect(await dashboard()).toMatchObject({ rooms: [{ ...ref(room), name: room.name, xuStake: 0, humans: 1 }] })
    await api('post', '/retire').send({ rooms: [ref(room)] }).expect(200, { ok: true })
    expect(await dashboard()).toMatchObject({ rooms: [{ ...ref(room), retiring: true, connected: 1 }] })
    expect(server.store.getSocketRoomCode(socket.id!)).toBe(room.code)
    expect(server.store.getRoom(room.code)?.settings?.botPractice).toBe(true)
    expect(await socket.timeout(5000).emitWithAck('room:leave', {})).toMatchObject({ ok: true })
    await expect.poll(async () => (await dashboard()).rooms, { timeout: 5000 }).toEqual([])
  }, 15000)
})
