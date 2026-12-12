import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import bcrypt from 'bcryptjs'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Account } from '@prisma/client'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { hashToken } from '../modules/auth/services/auth.service.js'

const snapshotKey = 'admin-b2-' + randomUUID()
const server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>,
  url = ''
const prefix = 'b2' + randomUUID().replaceAll('-', '').slice(0, 10)
const password = 'Batch2-password-42'
const sockets: Socket[] = []
let admin: Account, mod: Account, player: Account, other: Account
const tokens: Record<string, string> = {}

async function token(accountId: string, createdAt?: Date) {
  const value = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: { accountId, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + 3600000), ...(createdAt ? { createdAt } : {}) }
  })
  return value
}
const api = (t: string) => ({
  get: (path: string) => request(server.app).get('/api' + path).auth(t, { type: 'bearer' }),
  post: (path: string, body: object = {}) => request(server.app).post('/api' + path).auth(t, { type: 'bearer' }).send(body),
  patch: (path: string, body: object) => request(server.app).patch('/api' + path).auth(t, { type: 'bearer' }).send(body),
  put: (path: string, body: object) => request(server.app).put('/api' + path).auth(t, { type: 'bearer' }).send(body)
})
async function socketFor(t: string) {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, auth: { token: t } })
  sockets.push(socket)
  await once(socket, 'connect')
  return socket
}
const ack = (socket: Socket, event: string, data: unknown = {}) => socket.timeout(10000).emitWithAck(event, data)
const withEnv = async (vars: Record<string, string>, run: () => Promise<void>) => {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  Object.assign(process.env, vars)
  try {
    await run()
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
}

beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  url = `http://127.0.0.1:${address.port}`
  const passwordHash = await bcrypt.hash(password, 4)
  ;[admin, mod, player, other] = await Promise.all(
    ['ADMIN', 'MODERATOR', 'PLAYER', 'PLAYER'].map((role, n) =>
      prisma.account.create({
        data: { username: `${prefix}_${n}`, displayName: `B2 ${role} ${n}`, role, isGuest: false, passwordHash }
      })
    )
  )
  for (const a of [admin, mod, player, other]) tokens[a.id] = await token(a.id)
}, 30000)

afterAll(async () => {
  for (const s of sockets) s.disconnect()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  await prisma.platformConfig.deleteMany({ where: { key: { in: ['announcements', 'maintenance'] } } })
  const ids = [admin, mod, player, other].map((a) => a.id)
  await prisma.banAppeal.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.notification.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
})

describe('announcements and maintenance', () => {
  it('lets only admins publish an announcement, pushes it to sockets and hides the author from players', async () => {
    const listener = await socketFor(tokens[player.id])
    expect((await api(tokens[mod.id]).post('/admin/announcements', { text: 'Bảo trì tối nay' })).status).toBe(403)
    expect((await api(tokens[admin.id]).post('/admin/announcements', { text: 'Hi' })).status).toBe(400)
    expect(
      (await api(tokens[admin.id]).post('/admin/announcements', { text: 'Quá khứ', endsAt: new Date(Date.now() - 1000).toISOString() })).status
    ).toBe(400)
    const pushed = new Promise<{ announcements: Array<{ id: string; text: string }> }>((resolve) =>
      listener.on('platform:notices', (n) => n.announcements.length && resolve(n))
    )
    const created = await api(tokens[admin.id]).post('/admin/announcements', { text: 'Máy chủ bảo trì lúc 23h', level: 'WARNING' })
    expect(created.status).toBe(200)
    expect((await pushed).announcements[0].text).toBe('Máy chủ bảo trì lúc 23h')
    const pub = await request(server.app).get('/api/notices')
    expect(pub.status).toBe(200)
    expect(pub.body.announcements).toEqual([expect.objectContaining({ id: created.body.id, level: 'WARNING' })])
    expect(JSON.stringify(pub.body)).not.toContain(admin.id)
    expect((await api(tokens[admin.id]).post(`/admin/announcements/${created.body.id}/end`)).status).toBe(200)
    expect((await request(server.app).get('/api/notices')).body.announcements).toEqual([])
    expect(await prisma.auditLog.count({ where: { actorId: admin.id, action: { in: ['ANNOUNCEMENT_CREATE', 'ANNOUNCEMENT_END'] } } })).toBe(2)
  })

  it('blocks new rooms and matches for players during maintenance, but not for admins', async () => {
    const playerSocket = await socketFor(tokens[player.id])
    const adminSocket = await socketFor(tokens[admin.id])
    expect((await api(tokens[mod.id]).put('/admin/maintenance', { enabled: true, reason: 'QA bảo trì' })).status).toBe(403)
    expect((await api(tokens[admin.id]).put('/admin/maintenance', { enabled: true })).status).toBe(400)
    expect((await api(tokens[admin.id]).put('/admin/maintenance', { enabled: true, message: '', reason: 'QA bảo trì' })).status).toBe(200)
    const blocked = await ack(playerSocket, 'room:create', { name: 'B2', game: 'CARO', visibility: 'PRIVATE', nickname: 'x' })
    expect(blocked).toMatchObject({ ok: false, code: 'MAINTENANCE' })
    expect(blocked.error).toContain('bảo trì')
    expect((await ack(playerSocket, 'matchmaking:join', { game: 'CARO' })).code).toBe('MAINTENANCE')
    const adminRoom = await ack(adminSocket, 'room:create', { name: 'B2 admin', game: 'CARO', visibility: 'PRIVATE', nickname: 'x' })
    expect(adminRoom.ok).toBe(true)
    // Joining an existing room is still allowed; only starting new matches is blocked.
    expect((await ack(playerSocket, 'room:join', { code: adminRoom.room.code, nickname: 'x' })).ok).toBe(true)
    expect((await ack(playerSocket, 'room:ready', { code: adminRoom.room.code, ready: true })).code).toBe('MAINTENANCE')
    expect((await request(server.app).get('/api/notices')).body.maintenance).toMatchObject({ enabled: true })
    expect((await api(tokens[admin.id]).put('/admin/maintenance', { enabled: false, reason: 'QA hết bảo trì' })).status).toBe(200)
    expect((await ack(playerSocket, 'room:ready', { code: adminRoom.room.code, ready: true })).ok).toBe(true)
    await ack(playerSocket, 'room:leave', { code: adminRoom.room.code })
    await ack(adminSocket, 'room:leave', { code: adminRoom.room.code })
    expect(await prisma.auditLog.count({ where: { actorId: admin.id, action: { in: ['MAINTENANCE_ON', 'MAINTENANCE_OFF'] } } })).toBe(2)
  })
})

describe('admin session security', () => {
  it('expires an idle staff session on admin requests and deletes it', async () => {
    await withEnv({ ADMIN_SESSION_IDLE_MINUTES: '1' }, async () => {
      const stale = await token(mod.id, new Date(Date.now() - 5 * 60_000))
      const res = await api(stale).get('/admin/users')
      expect(res.status).toBe(401)
      expect(res.body.code).toBe('ADMIN_IDLE')
      expect(await prisma.session.count({ where: { tokenHash: hashToken(stale) } })).toBe(0)
      // A fresh session keeps working and its activity is remembered.
      const fresh = await token(mod.id)
      expect((await api(fresh).get('/admin/users')).status).toBe(200)
      expect((await api(fresh).get('/admin/users')).status).toBe(200)
    })
  })

  it('requires re-entering the password for sensitive actions, per session, with a failure limit', async () => {
    await withEnv({ ADMIN_STEP_UP_REQUIRED: '1' }, async () => {
      const t = tokens[admin.id]
      const role = await api(t).patch(`/admin/users/${other.id}/role`, { role: 'MODERATOR', reason: 'QA step-up' })
      expect(role.status).toBe(403)
      expect(role.body.code).toBe('STEP_UP_REQUIRED')
      // Moderators get a plain permission error, not a password prompt.
      expect((await api(tokens[mod.id]).patch(`/admin/users/${other.id}/role`, { role: 'MODERATOR', reason: 'QA' })).body.code).not.toBe('STEP_UP_REQUIRED')
      expect((await api(t).get('/admin/export/users')).body.code).toBe('STEP_UP_REQUIRED')
      expect((await api(t).post(`/admin/users/${other.id}/password`, { reason: 'QA step-up' })).body.code).toBe('STEP_UP_REQUIRED')
      expect((await api(t).post(`/admin/users/${other.id}/coins`, { amount: 5, reason: 'QA step-up', requestId: randomUUID() })).body.code).toBe('STEP_UP_REQUIRED')
      const wrong = await api(t).post('/admin/step-up', { password: 'not-the-password' })
      expect(wrong.status).toBe(403)
      expect(wrong.body.code).toBe('STEP_UP_FAILED')
      expect(await prisma.auditLog.count({ where: { actorId: admin.id, action: 'ADMIN_STEP_UP_FAILED' } })).toBe(1)
      expect((await api(t).post('/admin/step-up', { password })).status).toBe(200)
      expect((await api(t).patch(`/admin/users/${other.id}/role`, { role: 'MODERATOR', reason: 'QA step-up' })).status).toBe(200)
      expect((await api(t).patch(`/admin/users/${other.id}/role`, { role: 'PLAYER', reason: 'QA step-up back' })).status).toBe(200)
      expect((await api(t).get('/admin/export/users')).status).toBe(200)
      // The confirmation belongs to that session only.
      const second = await token(admin.id)
      expect((await api(second).get('/admin/export/users')).body.code).toBe('STEP_UP_REQUIRED')
      // The successful confirmation above reset the counter: five new wrong attempts lock re-entry.
      for (let n = 0; n < 5; n++) await api(second).post('/admin/step-up', { password: 'wrong-again' })
      const locked = await api(second).post('/admin/step-up', { password })
      expect(locked.status).toBe(429)
      expect(locked.body.code).toBe('STEP_UP_LOCKED')
    })
  })
})

describe('ban history and appeals', () => {
  const login = (account: Account, pass = password) =>
    request(server.app).post('/api/auth/login').send({ login: account.username, password: pass })

  it('tells a banned player (only with the right password) why, and lets them appeal once per ban', async () => {
    expect((await api(tokens[mod.id]).post(`/admin/users/${player.id}/ban`, { days: 3, reason: 'Spam phòng chờ' })).status).toBe(200)
    const wrong = await login(player, 'wrong-password')
    expect(wrong.status).toBe(401)
    expect(JSON.stringify(wrong.body)).not.toContain('Spam')
    const banned = await login(player)
    expect(banned.status).toBe(403)
    expect(banned.body).toMatchObject({ code: 'ACCOUNT_BANNED', reason: 'Spam phòng chờ', appeal: null, appealsAvailable: true })
    expect(banned.headers['set-cookie']).toBeUndefined()
    const appeal = (text: string, pass = password) =>
      request(server.app).post('/api/auth/appeal').send({ login: player.username, password: pass, text })
    expect((await appeal('ngắn')).status).toBe(400)
    expect((await appeal('Tôi bị nhầm, xin xem lại giúp tôi.', 'wrong-password')).status).toBe(401)
    expect((await appeal('Tôi bị nhầm, xin xem lại giúp tôi.')).body).toEqual({ status: 'PENDING' })
    expect((await appeal('Gửi thêm lần nữa cho chắc chắn.')).status).toBe(409)
    expect((await login(player)).body.appeal).toEqual({ status: 'PENDING', note: null })

    const list = await api(tokens[mod.id]).get('/admin/appeals?status=PENDING')
    const item = list.body.items.find((a: { accountId: string }) => a.accountId === player.id)
    expect(item).toMatchObject({ text: 'Tôi bị nhầm, xin xem lại giúp tôi.', stillBanned: true })
    expect((await api(tokens[player.id]).get('/admin/appeals')).status).toBe(401)
    const rejected = await api(tokens[mod.id]).post(`/admin/appeals/${item.id}/review`, { decision: 'REJECT', note: 'Có bằng chứng spam' })
    expect(rejected.status).toBe(200)
    expect((await api(tokens[admin.id]).post(`/admin/appeals/${item.id}/review`, { decision: 'ACCEPT', note: 'Thử lại' })).status).toBe(409)
    expect((await login(player)).body.appeal).toEqual({ status: 'REJECTED', note: 'Có bằng chứng spam' })
  })

  it('accepting an appeal unbans through the audited path, notifies the player and shows ban history', async () => {
    expect((await api(tokens[mod.id]).post(`/admin/users/${player.id}/ban`, { days: 7, reason: 'Ngôn từ xúc phạm' })).status).toBe(200)
    expect(
      (await request(server.app).post('/api/auth/appeal').send({ login: player.username, password, text: 'Lần này tôi không vi phạm, xin xem lại.' })).status
    ).toBe(200)
    const appeal = await prisma.banAppeal.findFirstOrThrow({ where: { accountId: player.id, status: 'PENDING' } })
    const accepted = await api(tokens[admin.id]).post(`/admin/appeals/${appeal.id}/review`, { decision: 'ACCEPT', note: 'Đã xác minh nhầm' })
    expect(accepted.body).toEqual({ ok: true, status: 'ACCEPTED' })
    expect((await login(player)).status).toBe(200)
    const notes = await prisma.notification.findMany({ where: { accountId: player.id } })
    expect(notes.filter((n) => (n.payload as { kind?: string }).kind === 'BAN_APPEAL').length).toBe(2)
    expect(await prisma.auditLog.count({ where: { actorId: admin.id, action: 'BAN_APPEAL_ACCEPT', targetId: player.id } })).toBe(1)

    const detail = await api(tokens[admin.id]).get(`/admin/users/${player.id}`)
    const kinds = detail.body.banHistory.map((e: { kind: string; days: number }) => `${e.kind}:${e.days}`)
    expect(kinds.slice(0, 3)).toEqual(['UNBAN:0', 'BAN:7', 'BAN:3'])
    expect(detail.body.banHistory[1]).toMatchObject({ reason: 'Ngôn từ xúc phạm', actorName: mod.displayName })
    expect(detail.body.suggestedBanDays).toBe(14)
    expect(detail.body.appeals.map((a: { status: string }) => a.status)).toEqual(['ACCEPTED', 'REJECTED'])
  })

  it('does not let a moderator decide appeals of staff accounts', async () => {
    await prisma.account.update({ where: { id: other.id }, data: { role: 'MODERATOR', bannedUntil: new Date(Date.now() + 86400000) } })
    const appeal = await prisma.banAppeal.create({ data: { accountId: other.id, bannedUntil: (await prisma.account.findUniqueOrThrow({ where: { id: other.id } })).bannedUntil!, text: 'Xin mở khóa tài khoản giúp tôi.' } })
    expect((await api(tokens[mod.id]).post(`/admin/appeals/${appeal.id}/review`, { decision: 'ACCEPT', note: 'QA kiểm tra' })).status).toBe(403)
    expect((await prisma.banAppeal.findUniqueOrThrow({ where: { id: appeal.id } })).status).toBe('PENDING')
    await prisma.account.update({ where: { id: other.id }, data: { role: 'PLAYER', bannedUntil: null } })
  })
})

describe('chat log viewer', () => {
  it('shows a room or a single match window to staff, flags hidden messages and never exposes socket ids', async () => {
    const code = 'Q' + randomBytes(3).toString('hex').toUpperCase().replace(/[^A-Z2-9]/g, 'Z').slice(0, 5).padEnd(5, 'Z')
    const t0 = Date.now() - 3600_000
    const roomA = await prisma.liveRoom.create({ data: { code, name: 'Chat A', game: 'CARO', createdAt: new Date(t0) } })
    const msg = (text: string, at: number, extra = {}) =>
      prisma.chatMessage.create({
        data: { roomId: roomA.id, senderSocketId: 'sock-' + randomUUID(), clientMessageId: randomUUID(), nickname: 'Bình', text, sentAt: new Date(at), ...extra }
      })
    await msg('trước trận', t0 + 1000)
    await msg('trong trận', t0 + 60_000)
    await msg('bị ẩn', t0 + 61_000, { deletedAt: new Date() })
    await msg('sau trận', t0 + 300_000)
    const match = await prisma.matchRecord.create({
      data: { id: 'b2-chat-' + randomUUID(), roomCode: code, game: 'CARO', participants: [], config: {}, status: 'FINISHED', startedAt: new Date(t0 + 30_000), endedAt: new Date(t0 + 120_000) }
    })
    try {
      // The earlier ban revoked the player's sessions, so sign them in again.
      expect((await api(await token(player.id)).get('/admin/chat?roomCode=' + code)).status).toBe(403)
      expect((await api(tokens[mod.id]).get('/admin/chat')).status).toBe(400)
      expect((await api(tokens[mod.id]).get(`/admin/chat?roomCode=${code}&matchId=${match.id}`)).status).toBe(400)
      const byRoom = await api(tokens[mod.id]).get('/admin/chat?roomCode=' + code)
      expect(byRoom.status).toBe(200)
      expect(byRoom.body.items.map((m: { text: string }) => m.text)).toEqual(['sau trận', 'bị ẩn', 'trong trận', 'trước trận'])
      expect(byRoom.body.items.find((m: { text: string }) => m.text === 'bị ẩn').hidden).toBe(true)
      expect(JSON.stringify(byRoom.body)).not.toContain('sock-')
      const byMatch = await api(tokens[mod.id]).get('/admin/chat?matchId=' + match.id)
      expect(byMatch.body.items.map((m: { text: string }) => m.text)).toEqual(['bị ẩn', 'trong trận'])
      expect(byMatch.body.roomCode).toBe(code)
      const paged = await api(tokens[mod.id]).get(`/admin/chat?roomCode=${code}&pageSize=2&page=2`)
      expect(paged.body).toMatchObject({ total: 4, pageCount: 2 })
      expect(paged.body.items.map((m: { text: string }) => m.text)).toEqual(['trong trận', 'trước trận'])
    } finally {
      await prisma.chatMessage.deleteMany({ where: { roomId: roomA.id } })
      await prisma.liveRoom.delete({ where: { id: roomA.id } })
      await prisma.matchRecord.delete({ where: { id: match.id } })
    }
  })
})
