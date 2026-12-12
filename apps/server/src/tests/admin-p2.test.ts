import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { compare } from 'bcryptjs'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { csvCell } from '../modules/admin/services/admin-export.js'

const snapshotKey = 'admin-p2-' + randomUUID()
const server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>,
  url = ''
const clients: Socket[] = []
type User = { id: string; cookie: string; socket: Socket; username: string }
const users: User[] = []
const ack = (socket: Socket, event: string, data: unknown = {}) => socket.timeout(10000).emitWithAck(event, data)
const as = (u: User) => ({
  get: (path: string) => request(server.app).get('/api' + path).set('Cookie', u.cookie),
  post: (path: string, body: object) => request(server.app).post('/api' + path).set('Cookie', u.cookie).send(body)
})

async function socketFor(cookie: string) {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
  clients.push(socket)
  await once(socket, 'connect')
  return socket
}
let admin: User, mod: User, host: User, guest: User

beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, snapshotKey)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  url = `http://127.0.0.1:${address.port}`
  for (let i = 0; i < 4; i++) {
    const username = 'p2' + randomUUID().replaceAll('-', '').slice(0, 14)
    const res = await request(server.app)
      .post('/api/auth/register')
      .send({ username, email: username + '@example.test', displayName: 'P2 user ' + i, password: 'Test-password-long-42' })
    expect(res.status).toBe(200)
    const cookie = res.headers['set-cookie'][0].split(';')[0]
    users.push({ id: res.body.id, cookie, username, socket: await socketFor(cookie) })
  }
  ;[admin, mod, host, guest] = users
  await prisma.account.update({ where: { id: admin.id }, data: { role: 'ADMIN' } })
  await prisma.account.update({ where: { id: mod.id }, data: { role: 'MODERATOR' } })
}, 30000)

afterAll(async () => {
  for (const c of clients) c.disconnect()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: snapshotKey } })
  const ids = users.map((u) => u.id)
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
})

async function roomWithGuest(name: string) {
  const created = await ack(host.socket, 'room:create', { name, game: 'CARO', visibility: 'PRIVATE', nickname: 'x' })
  const code = created.room.code as string
  expect((await ack(guest.socket, 'room:join', { code, nickname: 'x' })).ok).toBe(true)
  return code
}

describe('ADM-09 admin room moderation', () => {
  it('kicks a member with a reason, notifies their socket and audits it; moderators may kick but not close', async () => {
    const code = await roomWithGuest('P2 kick')
    expect((await as(mod).post(`/admin/rooms/${code}/kick`, { accountId: guest.id })).status).toBe(400)
    expect((await as(mod).post(`/admin/rooms/${code}/kick`, { accountId: randomUUID(), reason: 'QA kick' })).status).toBe(404)
    expect((await as(host).post(`/admin/rooms/${code}/kick`, { accountId: guest.id, reason: 'QA kick' })).status).toBe(403)
    expect((await as(mod).post(`/admin/rooms/${code}/close`, { reason: 'QA close' })).status).toBe(403)
    const kicked = once(guest.socket, 'room:kicked')
    const res = await as(mod).post(`/admin/rooms/${code}/kick`, { accountId: guest.id, reason: 'Ngôn từ không phù hợp' })
    expect(res.status).toBe(200)
    expect((await kicked)[0]).toMatchObject({ reason: 'Ngôn từ không phù hợp', byAdmin: true })
    const room = server.store.getRoom(code)!
    expect(room.players.some((p) => p.accountId === guest.id)).toBe(false)
    expect(room.messages.at(-1)?.text).toContain('Quản trị viên đã mời')
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'ROOM_KICK', actorId: mod.id, targetId: guest.id } })
    expect(log.details).toMatchObject({ code, reason: 'Ngôn từ không phù hợp' })
    const rejoin = await ack(guest.socket, 'room:join', { code, nickname: 'x' })
    expect(rejoin.ok).toBe(false)
    expect(rejoin.error).toContain('quản trị viên')
    await ack(host.socket, 'room:leave', { code })
  })

  it('does not let a moderator kick staff, but lets an admin do it', async () => {
    const created = await ack(host.socket, 'room:create', { name: 'P2 staff', game: 'CARO', visibility: 'PRIVATE', nickname: 'x' })
    const code = created.room.code as string
    expect((await ack(admin.socket, 'room:join', { code, nickname: 'x' })).ok).toBe(true)
    const denied = await as(mod).post(`/admin/rooms/${code}/kick`, { accountId: admin.id, reason: 'QA staff kick' })
    expect(denied.status).toBe(403)
    expect(server.store.getRoom(code)!.players.some((p) => p.accountId === admin.id)).toBe(true)
    expect(await prisma.auditLog.count({ where: { action: 'ROOM_KICK', targetId: admin.id } })).toBe(0)
    expect((await as(admin).post(`/admin/rooms/${code}/kick`, { accountId: host.id, reason: 'QA admin kick' })).status).toBe(200)
    await ack(admin.socket, 'room:leave', { code })
  })

  it('closes a room for everyone with a reason (ADMIN) and the room disappears from the admin list', async () => {
    const code = await roomWithGuest('P2 close')
    const hostKicked = once(host.socket, 'room:kicked'),
      guestKicked = once(guest.socket, 'room:kicked')
    expect((await as(admin).get('/admin/rooms?q=' + code)).body.total).toBe(1)
    expect((await as(admin).post(`/admin/rooms/${code}/close`, { reason: 'Bảo trì phòng' })).status).toBe(200)
    expect((await hostKicked)[0]).toMatchObject({ closed: true, reason: 'Bảo trì phòng' })
    expect((await guestKicked)[0]).toMatchObject({ closed: true })
    expect(server.store.getRoom(code)).toBeUndefined()
    expect((await as(admin).get('/admin/rooms?q=' + code)).body.total).toBe(0)
    expect(await prisma.auditLog.count({ where: { action: 'ROOM_CLOSE', actorId: admin.id } })).toBe(1)
  })
})

describe('ADM-07 revoke disconnects sockets through the admin bus', () => {
  it('disconnects a banned player socket and rejects their session', async () => {
    const expired = once(guest.socket, 'session:expired')
    expect((await as(mod).post(`/admin/users/${guest.id}/ban`, { days: 1, reason: 'QA ban socket' })).status).toBe(200)
    await expired
    expect((await as(guest).get('/me')).status).toBe(401)
    expect((await as(mod).post(`/admin/users/${guest.id}/ban`, { days: 0, reason: 'QA unban socket' })).status).toBe(200)
  })
})

describe('ADM-15 password reset, bulk actions, export and activity', () => {
  it('resets a password with a generated value shown once, revokes sessions and never audits the password', async () => {
    expect((await as(mod).post(`/admin/users/${host.id}/password`, { reason: 'QA reset' })).status).toBe(403)
    expect((await as(admin).post(`/admin/users/${admin.id}/password`, { reason: 'QA self' })).status).toBe(403)
    expect((await as(admin).post(`/admin/users/${host.id}/password`, { reason: 'QA', password: 'short' })).status).toBe(400)
    const res = await as(admin).post(`/admin/users/${host.id}/password`, { reason: 'QA quên mật khẩu' })
    expect(res.status).toBe(200)
    const generated = res.body.generatedPassword as string
    expect(generated.length).toBeGreaterThanOrEqual(10)
    const stored = await prisma.account.findUniqueOrThrow({ where: { id: host.id } })
    expect(await compare(generated, stored.passwordHash!)).toBe(true)
    expect((await as(host).get('/me')).status).toBe(401)
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'USER_PASSWORD_RESET', targetId: host.id } })
    expect(JSON.stringify(log.details)).not.toContain(generated)
    const login = await request(server.app).post('/api/auth/login').send({ login: host.username, password: generated })
    expect(login.status).toBe(200)
    host.cookie = login.headers['set-cookie'][0].split(';')[0]
    const chosen = await as(admin).post(`/admin/users/${host.id}/password`, { reason: 'QA chọn mật khẩu', password: 'Chosen-password-99' })
    expect(chosen.body).toEqual({ ok: true })
  })

  it('bans up to 50 users at once with a per-user result and one audit entry each', async () => {
    const ids = [host.id, guest.id, admin.id, randomUUID()]
    expect((await as(mod).post('/admin/users-bulk', { action: 'ban', ids, reason: 'QA bulk' })).status).toBe(400)
    expect((await as(mod).post('/admin/users-bulk', { action: 'ban', ids: Array.from({ length: 51 }, randomUUID), days: 1, reason: 'QA' })).status).toBe(400)
    expect((await as(mod).post('/admin/users-bulk', { action: 'revoke', ids, reason: 'QA bulk' })).status).toBe(403)
    const res = await as(mod).post('/admin/users-bulk', { action: 'ban', ids, days: 3, reason: 'QA bulk ban' })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ succeeded: 2, failed: 2 })
    expect(res.body.results.find((r: { id: string }) => r.id === admin.id)).toMatchObject({ ok: false, code: 'PROTECTED_ROLE' })
    expect(res.body.results.find((r: { id: string }) => r.id === ids[3])).toMatchObject({ ok: false, code: 'NOT_FOUND' })
    expect(await prisma.auditLog.count({ where: { action: 'USER_BAN', actorId: mod.id, targetId: { in: [host.id, guest.id] } } })).toBeGreaterThanOrEqual(2)
    const unban = await as(mod).post('/admin/users-bulk', { action: 'unban', ids: [host.id, guest.id], reason: 'QA bulk unban' })
    expect(unban.body).toMatchObject({ succeeded: 2, failed: 0 })
  })

  it('streams a CSV export for admins only, neutralises formulas and audits the export', async () => {
    await prisma.account.update({ where: { id: guest.id }, data: { displayName: '=HYPERLINK("x")' } })
    expect((await as(mod).get('/admin/export/users')).status).toBe(403)
    expect((await as(admin).get('/admin/export/secrets')).status).toBe(404)
    expect((await as(admin).get('/admin/export/users?role=ROOT')).status).toBe(400)
    expect((await as(admin).get('/admin/export/users?unknown=1')).status).toBe(400)
    const res = await as(admin).get('/admin/export/users?q=' + guest.username)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('text/csv')
    expect(res.headers['content-disposition']).toContain('attachment')
    const lines = res.text.replace(/^\uFEFF/, '').trim().split('\r\n')
    expect(lines[0]).toBe('"id","username","displayName","email","role","isGuest","bannedUntil","balance","ownedSkins","createdAt"')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`)
    expect(res.text).not.toContain('passwordHash')
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'EXPORT', actorId: admin.id } })
    expect(log.details).toMatchObject({ kind: 'users', rows: 1 })
    const audit = await as(admin).get('/admin/export/audit?actorId=' + mod.id)
    expect(audit.status).toBe(200)
    expect(audit.text.split('\r\n').length).toBeGreaterThan(2)
    expect((await as(admin).get('/admin/export/wallet')).status).toBe(200)
  })

  it('escapes CSV cells against formula injection', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`)
    expect(csvCell('+cmd')).toBe(`"'+cmd"`)
    expect(csvCell('-2')).toBe(`"'-2"`)
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`)
    expect(csvCell('a "quoted" value')).toBe('"a ""quoted"" value"')
    expect(csvCell(null)).toBe('""')
    expect(csvCell(-50)).toBe('"-50"')
    expect(csvCell('-50')).toBe(`"'-50"`)
  })

  it('counts players active in the last 1/7/30 days from match participation only', async () => {
    const match = await prisma.matchRecord.create({
      data: {
        id: 'p2-active-' + randomUUID(),
        roomCode: 'QAACTV',
        game: 'CARO',
        participants: [],
        config: {},
        startedAt: new Date(Date.now() - 3 * 86400000)
      }
    })
    const before = (await as(admin).get('/admin/stats')).body.activity
    await prisma.matchParticipant.create({ data: { matchId: match.id, accountId: host.id } })
    const after = (await as(admin).get('/admin/stats')).body
    expect(after.errors).toEqual({})
    expect(after.activity).toMatchObject({ dau: before.dau, wau: before.wau + 1, mau: before.mau + 1 })
    await prisma.matchRecord.delete({ where: { id: match.id } })
  })
})

// One extra moderator with no earlier writes, shared by the rate-limit tests (registration is rate limited per IP).
let limiterUser: User | undefined
async function freshModerator() {
  if (limiterUser) return limiterUser
  const username = 'p2rl' + randomUUID().replaceAll('-', '').slice(0, 12)
  const reg = await request(server.app)
    .post('/api/auth/register')
    .send({ username, email: username + '@example.test', displayName: 'P2 limiter', password: 'Test-password-long-42' })
  expect(reg.status).toBe(200)
  limiterUser = { id: reg.body.id, cookie: reg.headers['set-cookie'][0].split(';')[0], username, socket: guest.socket }
  users.push(limiterUser)
  await prisma.account.update({ where: { id: limiterUser.id }, data: { role: 'MODERATOR' } })
  return limiterUser
}
/** Pins Date.now() inside a distinct future minute window so budgets never straddle a boundary or collide. */
const pinWindow = (minutesAhead: number) =>
  vi.spyOn(Date, 'now').mockReturnValue((Math.floor(Date.now() / 60_000) + minutesAhead) * 60_000 + 1_000)

describe('admin write rate limit', () => {
  it('charges a bulk request one write per account, so bulk cannot bypass the limit', async () => {
    const bulkMod = await freshModerator()
    const previous = process.env.ADMIN_WRITE_LIMIT_PER_MINUTE
    process.env.ADMIN_WRITE_LIMIT_PER_MINUTE = '3'
    const clock = pinWindow(10)
    try {
      const ids = [host.id, guest.id, randomUUID(), randomUUID()]
      const res = await as(bulkMod).post('/admin/users-bulk', { action: 'unban', ids, reason: 'QA bulk limit' })
      expect(res.status).toBe(429)
      expect(await prisma.auditLog.count({ where: { actorId: bulkMod.id } })).toBe(0)
    } finally {
      clock.mockRestore()
      if (previous === undefined) delete process.env.ADMIN_WRITE_LIMIT_PER_MINUTE
      else process.env.ADMIN_WRITE_LIMIT_PER_MINUTE = previous
    }
  })

  it('returns 429 after the per-account budget and does not limit other admins or reads', async () => {
    const limiter = await freshModerator()
    const previous = process.env.ADMIN_WRITE_LIMIT_PER_MINUTE
    process.env.ADMIN_WRITE_LIMIT_PER_MINUTE = '3'
    const clock = pinWindow(20)
    try {
      for (let i = 0; i < 3; i++)
        expect((await as(limiter).post(`/admin/users/${host.id}/ban`, { days: 0, reason: 'QA limit ' + i })).status).toBe(200)
      const limited = await as(limiter).post(`/admin/users/${host.id}/ban`, { days: 0, reason: 'QA limit x' })
      expect(limited.status).toBe(429)
      expect(limited.body.code).toBe('ADMIN_RATE_LIMIT')
      expect(limited.headers['retry-after']).toBe('60')
      expect((await as(limiter).get('/admin/users')).status).toBe(200)
      // Another admin account has its own budget.
      expect((await as(admin).post(`/admin/users/${host.id}/ban`, { days: 0, reason: 'QA other admin' })).status).toBe(200)
    } finally {
      clock.mockRestore()
      if (previous === undefined) delete process.env.ADMIN_WRITE_LIMIT_PER_MINUTE
      else process.env.ADMIN_WRITE_LIMIT_PER_MINUTE = previous
    }
  })
})
