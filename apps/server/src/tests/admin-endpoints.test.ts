import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Account } from '@prisma/client'

// Skin image uploads go to Cloudinary; the HTTP contract (role check, audit) is tested without the network.
vi.mock('../modules/cosmetics/cosmetics.assets.js', () => ({
  uploadSkinAsset: vi.fn(async () => ({ url: '/api/media/multigame/skins/qa-asset', publicId: 'multigame/skins/qa-asset' }))
}))

import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { AdminManagementService } from '../modules/admin/services/admin-management.service.js'

const prefix = 'admep_' + randomUUID().replaceAll('-', '').slice(0, 8)
let admin: Account, mod: Account, player: Account, guest: Account
let adminToken = '', modToken = '', playerToken = '', guestToken = ''
const configKeys = ['enabledGames', 'chatBlockedWords', 'words:' + prefix]
let savedConfig: Array<{ key: string; value: unknown }> = []

async function token(accountId: string) {
  const value = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: { accountId, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + 3600000) }
  })
  return value
}
const send = (method: 'get' | 'post' | 'patch', url: string, body?: unknown, t = adminToken) => {
  const r = request(app)[method]('/api' + url).auth(t, { type: 'bearer' })
  return body === undefined ? r : r.send(body as object)
}
const audits = (action: string, targetId?: string) =>
  prisma.auditLog.count({ where: { action, actorId: admin.id, ...(targetId ? { targetId } : {}) } })
const words = (n: number) => Array.from({ length: n }, (_, i) => `tu${prefix}${i}`)

beforeAll(async () => {
  ;[admin, mod, player, guest] = await Promise.all(
    ['ADMIN', 'MODERATOR', 'PLAYER', 'GUEST'].map((role) =>
      prisma.account.create({
        data: {
          username: prefix + '_' + role.toLowerCase(),
          displayName: prefix.slice(0, 10) + ' ' + role.slice(0, 3),
          role: role === 'GUEST' ? 'PLAYER' : role,
          isGuest: role === 'GUEST'
        }
      })
    )
  )
  ;[adminToken, modToken, playerToken, guestToken] = await Promise.all(
    [admin, mod, player, guest].map((a) => token(a.id))
  )
  savedConfig = await prisma.platformConfig.findMany({ where: { key: { in: configKeys } } })
}, 30000)

afterAll(async () => {
  await prisma.platformConfig.deleteMany({ where: { key: { in: configKeys } } })
  for (const c of savedConfig)
    await prisma.platformConfig.create({ data: { key: c.key, value: c.value as object } })
  await prisma.skinItem.deleteMany({ where: { slug: { startsWith: prefix.replaceAll('_', '-') } } })
  const ids = (await prisma.account.findMany({ where: { username: { startsWith: prefix } }, select: { id: true } })).map((a) => a.id)
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
})

describe('admin rooms', () => {
  it('lists runtime rooms for admin and moderator only and validates the room code', async () => {
    for (const t of [adminToken, modToken]) {
      const res = await send('get', '/admin/rooms?pageSize=5', undefined, t)
      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({ page: 1, pageSize: 5 })
      expect(Array.isArray(res.body.items)).toBe(true)
    }
    expect((await send('get', '/admin/rooms', undefined, playerToken)).status).toBe(403)
    expect((await send('get', '/admin/rooms', undefined, guestToken)).status).toBe(403)
    expect((await request(app).get('/api/admin/rooms')).status).toBe(401)
    expect((await send('get', '/admin/rooms/bad')).status).toBe(400)
    expect((await send('get', '/admin/rooms/ZZZZZZ')).status).toBe(404)
  })
})

describe('admin content configuration', () => {
  it('updates the game catalog with validation, audit and admin-only access', async () => {
    expect((await send('patch', '/admin/catalog', { games: ['CHESS'] }, modToken)).status).toBe(403)
    expect((await send('patch', '/admin/catalog', { games: [] })).status).toBe(400)
    expect((await send('patch', '/admin/catalog', { games: ['CHESS'], extra: true })).status).toBe(400)
    const before = await audits('GAME_CATALOG_UPDATE')
    expect((await send('patch', '/admin/catalog', { games: ['CHESS', 'CARO'] })).status).toBe(200)
    expect((await prisma.platformConfig.findUniqueOrThrow({ where: { key: 'enabledGames' } })).value).toEqual(['CHESS', 'CARO'])
    expect(await audits('GAME_CATALOG_UPDATE')).toBe(before + 1)
  })

  it('saves a word pack, rejecting short or duplicate-after-normalising lists', async () => {
    const key = prefix
    expect((await send('post', '/admin/words', { key, words: words(20) }, modToken)).status).toBe(403)
    expect((await send('post', '/admin/words', { key, words: words(19) })).status).toBe(400)
    const dup = [...words(19), 'Đá']
    dup[0] = 'da'
    expect((await send('post', '/admin/words', { key, words: dup })).status).toBe(400)
    expect((await send('post', '/admin/words', { key: 'Bad Key', words: words(20) })).status).toBe(400)
    expect((await send('post', '/admin/words', { key, words: words(20) })).status).toBe(200)
    expect((await prisma.platformConfig.findUniqueOrThrow({ where: { key: 'words:' + key } })).value).toHaveLength(20)
    expect(await audits('WORD_PACK_UPDATE')).toBeGreaterThan(0)
  })

  it('saves the chat filter for admins only and blocks unknown fields', async () => {
    expect((await send('post', '/admin/chat-filter', { words: ['xau'] }, modToken)).status).toBe(403)
    expect((await send('post', '/admin/chat-filter', { words: ['xau'], role: 'ADMIN' })).status).toBe(400)
    expect((await send('post', '/admin/chat-filter', { words: ['xau', 'te'] })).status).toBe(200)
    expect((await prisma.platformConfig.findUniqueOrThrow({ where: { key: 'chatBlockedWords' } })).value).toEqual(['xau', 'te'])
    expect(await audits('CHAT_FILTER_UPDATE')).toBeGreaterThan(0)
  })
})

describe('admin user management', () => {
  it('creates PLAYER and MODERATOR accounts with a hashed password, never an ADMIN', async () => {
    const body = { username: prefix + '_new', displayName: 'QA mới', password: 'Qa-password-123', role: 'MODERATOR' }
    expect((await send('post', '/admin/users', body, modToken)).status).toBe(403)
    expect((await send('post', '/admin/users', { ...body, role: 'ADMIN' })).status).toBe(400)
    expect((await send('post', '/admin/users', { ...body, password: 'short' })).status).toBe(400)
    const created = await send('post', '/admin/users', body)
    expect(created.status).toBe(200)
    expect(created.body).toMatchObject({ username: prefix + '_new', role: 'MODERATOR', isGuest: false })
    expect(created.body).not.toHaveProperty('passwordHash')
    const stored = await prisma.account.findUniqueOrThrow({ where: { id: created.body.id } })
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/)
    expect((await send('post', '/admin/users', body)).status).toBe(409)
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'USER_CREATE', targetId: created.body.id } })
    expect(JSON.stringify(log.details)).not.toContain('Qa-password-123')
  })

  it('edits a profile with a reason and records before/after in the audit', async () => {
    const url = '/admin/users/' + player.id + '/profile'
    expect((await send('patch', url, { displayName: 'QA đổi tên', email: null, reason: 'QA' + ' sửa' }, modToken)).status).toBe(403)
    expect((await send('patch', url, { displayName: 'QA đổi tên', email: null })).status).toBe(400)
    const res = await send('patch', url, { displayName: 'QA đổi tên', email: null, reason: 'QA đổi hồ sơ' })
    expect(res.status).toBe(200)
    expect(res.body.displayName).toBe('QA đổi tên')
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'USER_PROFILE', targetId: player.id } })
    expect(log.details).toMatchObject({ before: { displayName: player.displayName }, after: { displayName: 'QA đổi tên' } })
  })

  it('forbids editing another admin profile or your own account through the admin route', async () => {
    const other = await prisma.account.create({
      data: { username: prefix + '_admin3', displayName: 'QA admin 3', role: 'ADMIN', isGuest: false, email: prefix + '3@example.test' }
    })
    const body = { displayName: 'Hijacked', email: 'attacker@example.test', reason: 'QA attempt' }
    const otherAdmin = await send('patch', '/admin/users/' + other.id + '/profile', body)
    expect(otherAdmin.status).toBe(403)
    expect(otherAdmin.body.code).toBe('ADMIN_PROFILE')
    const self = await send('patch', '/admin/users/' + admin.id + '/profile', body)
    expect(self.status).toBe(403)
    expect(self.body.code).toBe('SELF_ACTION')
    const unchanged = await prisma.account.findUniqueOrThrow({ where: { id: other.id } })
    expect(unchanged).toMatchObject({ displayName: 'QA admin 3', email: prefix + '3@example.test' })
    expect((await send('post', '/admin/users/' + admin.id + '/revoke', { reason: 'QA self' })).body.code).toBe('SELF_ACTION')
  })

  it('never removes the last admin when two admins demote each other at the same time', async () => {
    const others = await prisma.account.findMany({
      where: { role: 'ADMIN', isGuest: false, id: { not: admin.id } },
      select: { id: true }
    })
    const second = await prisma.account.create({
      data: { username: prefix + '_admin2', displayName: 'QA admin 2', role: 'ADMIN', isGuest: false }
    })
    const secondToken = await token(second.id)
    // Isolate the two QA admins so the last-admin rule is reachable; restored below.
    await prisma.account.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { role: 'PLAYER' } })
    try {
      const results = await Promise.all([
        send('patch', '/admin/users/' + second.id + '/role', { role: 'PLAYER', reason: 'QA race one' }),
        send('patch', '/admin/users/' + admin.id + '/role', { role: 'PLAYER', reason: 'QA race two' }, secondToken)
      ])
      const statuses = results.map((r) => r.status).sort()
      expect(statuses.filter((s) => s === 200)).toHaveLength(1)
      // The loser either hits LAST_ADMIN inside the transaction or has already lost its session.
      expect([401, 409]).toContain(statuses.find((s) => s !== 200))
      expect(await prisma.account.count({ where: { role: 'ADMIN', isGuest: false, id: { in: [admin.id, second.id] } } })).toBe(1)
      // Deterministic check of the same rule with an actor whose role changed after authentication.
      const survivor = await prisma.account.findFirstOrThrow({ where: { id: { in: [admin.id, second.id] }, role: 'ADMIN' } })
      const loser = survivor.id === admin.id ? second : admin
      await expect(
        new AdminManagementService(prisma).mutate({ ...loser, role: 'ADMIN' }, survivor.id, 'role', { role: 'PLAYER', reason: 'QA stale actor' })
      ).rejects.toMatchObject({ status: 409, code: 'LAST_ADMIN' })
    } finally {
      await prisma.account.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { role: 'ADMIN' } })
      await prisma.account.update({ where: { id: admin.id }, data: { role: 'ADMIN' } })
      adminToken = await token(admin.id)
    }
  })
})

describe('admin skins', () => {
  const slug = prefix.replaceAll('_', '-') + '-board'
  it('creates and updates skins for admins only with validation and audit', async () => {
    const body = { slug, name: 'QA Board', category: 'BOARD', price: 150 }
    expect((await send('post', '/admin/skins', body, modToken)).status).toBe(403)
    expect((await send('post', '/admin/skins', { ...body, price: -1 })).status).toBe(400)
    expect((await send('post', '/admin/skins', { ...body, ownerId: admin.id })).status).toBe(400)
    const created = await send('post', '/admin/skins', body)
    expect(created.status).toBe(200)
    const id = created.body.id ?? created.body.skin?.id
    expect((await prisma.skinItem.findUniqueOrThrow({ where: { id } })).slug).toBe(slug)
    expect((await send('patch', '/admin/skins/' + id, { price: 200 }, modToken)).status).toBe(403)
    expect((await send('patch', '/admin/skins/' + id, { price: 200 })).status).toBe(200)
    expect((await prisma.skinItem.findUniqueOrThrow({ where: { id } })).price).toBe(200)
    expect(await prisma.auditLog.count({ where: { actorId: admin.id, targetId: id, action: { in: ['SKIN_CREATE', 'SKIN_UPDATE'] } } })).toBe(2)
  })

  it('uploads skin assets for admins only and audits the upload', async () => {
    const image = { contentType: 'image/png', data: Buffer.from('qa').toString('base64') }
    expect((await send('post', '/admin/skin-assets', image, modToken)).status).toBe(403)
    const res = await send('post', '/admin/skin-assets', image)
    expect(res.status).toBe(200)
    expect(res.body.publicId).toBe('multigame/skins/qa-asset')
    expect(await audits('SKIN_ASSET_UPLOAD')).toBeGreaterThan(0)
  })
})

describe('admin reports context', () => {
  it('returns the reported message text with the report and hides it only with a reason', async () => {
    const room = await prisma.liveRoom.create({ data: { code: 'QAREP2', name: 'QA ' + prefix, game: 'CARO' } })
    const message = await prisma.chatMessage.create({
      data: { roomId: room.id, senderSocketId: player.id, clientMessageId: randomUUID(), nickname: 'QA', text: 'QA tin nhắn bị báo cáo' }
    })
    const report = await prisma.report.create({
      data: { reporterId: mod.id, targetId: player.id, messageId: message.id, reason: 'QA report ' + prefix }
    })
    try {
      const list = await send('get', '/admin/reports?q=' + prefix, undefined, modToken)
      expect(list.status).toBe(200)
      expect(list.body.items[0].message).toMatchObject({ text: 'QA tin nhắn bị báo cáo', hidden: false })
      const url = '/admin/messages/' + message.id + '/hide'
      expect((await send('post', url, { reportId: report.id }, modToken)).status).toBe(400)
      expect((await send('post', url, { reason: 'QA ẩn', reportId: report.id }, playerToken)).status).toBe(403)
      expect((await send('post', url, { reason: 'QA ẩn', reportId: report.id }, modToken)).status).toBe(200)
      expect((await send('get', '/admin/reports?q=' + prefix)).body.items[0].message.hidden).toBe(true)
    } finally {
      await prisma.report.delete({ where: { id: report.id } })
      await prisma.chatMessage.delete({ where: { id: message.id } })
      await prisma.liveRoom.delete({ where: { id: room.id } })
    }
  })
})

describe('admin stats sections', () => {
  it('returns every section and keeps the others when one section fails', async () => {
    const ok = await send('get', '/admin/stats?range=7d')
    expect(ok.status).toBe(200)
    expect(ok.body.errors).toEqual({})
    expect(ok.body.series).toHaveLength(7)
    expect(ok.body.period).not.toBeNull()
    expect(typeof ok.body.totals.registered).toBe('number')

    const spy = vi.spyOn(prisma.skinItem, 'count').mockRejectedValueOnce(new Error('connection pool exhausted'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const partial = await send('get', '/admin/stats?range=7d')
      expect(partial.status).toBe(200)
      expect(partial.body.errors).toEqual({ counters: 'UNAVAILABLE' })
      expect(partial.body.totals.registered).toBeNull()
      expect(partial.body.period).toEqual(ok.body.period)
      expect(partial.body.series).toHaveLength(7)
      expect(log.mock.calls.flat().join(' ')).not.toContain('connection pool exhausted')
    } finally {
      spy.mockRestore()
      log.mockRestore()
    }
    expect((await send('get', '/admin/stats', undefined, modToken)).status).toBe(200)
    expect((await send('get', '/admin/stats', undefined, playerToken)).status).toBe(403)
    expect((await send('get', '/admin/stats', undefined, guestToken)).status).toBe(403)
  })
})

describe('admin users created-date filter', () => {
  it('filters by Bangkok calendar days, inclusive at both ends, and rejects an inverted range', async () => {
    const names = ['early', 'inside', 'late'].map((n) => prefix + '_d' + n)
    // 2026-03-01 00:00 Bangkok = 2026-02-28T17:00Z; 2026-03-02 ends at 2026-03-02T17:00Z.
    const stamps = ['2026-02-28T16:59:59Z', '2026-02-28T17:00:00Z', '2026-03-02T17:00:00Z']
    await Promise.all(
      names.map((username, i) =>
        prisma.account.create({ data: { username, displayName: 'Date ' + i, createdAt: new Date(stamps[i]) } })
      )
    )
    const res = await send('get', `/admin/users?q=${prefix}_d&createdFrom=2026-03-01&createdTo=2026-03-02`)
    expect(res.status).toBe(200)
    expect(res.body.items.map((u: { username: string }) => u.username)).toEqual([prefix + '_dinside'])
    expect((await send('get', '/admin/users?createdFrom=2026-03-05&createdTo=2026-03-01')).status).toBe(400)
    expect((await send('get', '/admin/users?createdFrom=03-05-2026')).status).toBe(400)
  })
})