import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import type { Account } from '@prisma/client'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { adminPeriod } from '../modules/admin/services/admin-management.service.js'

const prefix = 'admqa_' + randomUUID().replaceAll('-', '').slice(0, 8),
  collection = 'QA ' + prefix
let admin: Account,
  mod: Account,
  player: Account,
  guest: Account,
  adminToken = '',
  modToken = '',
  playerToken = '',
  guestToken = ''
const skinIds: string[] = []
async function token(accountId: string) {
  const value = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: { accountId, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + 3600000) }
  })
  return value
}
const get = (url: string, t = adminToken) =>
  request(app)
    .get('/api' + url)
    .auth(t, { type: 'bearer' })
const post = (url: string, body: unknown, t = adminToken) =>
  request(app)
    .post('/api' + url)
    .auth(t, { type: 'bearer' })
    .send(body)
beforeAll(async () => {
  ;[admin, mod, player, guest] = await Promise.all(
    ['ADMIN', 'MODERATOR', 'PLAYER', 'GUEST'].map((role) =>
      prisma.account.create({
        data: {
          username: prefix + '_' + role.toLowerCase(),
          displayName: prefix + ' ' + role,
          role: role === 'GUEST' ? 'PLAYER' : role,
          isGuest: role === 'GUEST',
          email: prefix + '_' + role.toLowerCase() + '@example.test'
        }
      })
    )
  )
  ;[adminToken, modToken, playerToken, guestToken] = await Promise.all(
    [admin, mod, player, guest].map((a) => token(a.id))
  )
  for (const [index, category] of ['BOARD', 'PLAYER_FRAME', 'CAPTURE_EFFECT'].entries()) {
    const skin = await prisma.skinItem.create({
      data: {
        slug: prefix + '-' + index,
        name: 'QA ' + category,
        category,
        price: 100,
        collection,
        theme: {}
      }
    })
    skinIds.push(skin.id)
  }
}, 30000)
afterAll(async () => {
  await prisma.account.deleteMany({ where: { username: { startsWith: prefix } } })
  await prisma.skinItem.deleteMany({ where: { collection } })
  await prisma.auditLog.deleteMany({
    where: { actorId: { in: [admin.id, mod.id, player.id, guest.id] } }
  })
})
it('enforces roles for admin APIs and protects email and config from moderators', async () => {
  expect((await request(app).get('/api/admin/users')).status).toBe(401)
  for (const t of [playerToken, guestToken]) expect((await get('/admin/stats', t)).status).toBe(403)
  for (const path of [
    '/admin/wallets/summary',
    '/admin/wallets/transactions',
    '/admin/skins',
    '/admin/config'
  ])
    expect((await get(path, modToken)).status).toBe(403)
  const users = await get('/admin/users?q=' + prefix, modToken)
  expect(users.status).toBe(200)
  expect(users.body.items[0]).not.toHaveProperty('email')
  expect(users.body.items[0]).not.toHaveProperty('passwordHash')
  // Ported from the removed /admin/overview: moderators may read stats but never emails or config.
  const stats = await get('/admin/stats', modToken)
  expect(stats.status).toBe(200)
  expect(stats.body.recentUsers.every((u: object) => !('email' in u))).toBe(true)
  expect(stats.body).not.toHaveProperty('config')
  expect(
    (
      await post(
        '/admin/users/' + player.id + '/gifts',
        { skinIds, reason: 'QA test', requestId: randomUUID() },
        modToken
      )
    ).status
  ).toBe(403)
})
it('paginates more than 100 accounts with a stable secondary sort', async () => {
  await prisma.account.createMany({
    data: Array.from({ length: 115 }, (_, i) => ({
      username: prefix + '_page_' + i,
      displayName: prefix + ' same',
      isGuest: false
    }))
  })
  const one = await get(
      '/admin/users?q=' + prefix + '_page_&pageSize=100&sort=displayName&direction=asc'
    ),
    two = await get(
      '/admin/users?q=' + prefix + '_page_&pageSize=100&page=2&sort=displayName&direction=asc'
    )
  expect(one.body.total).toBe(115)
  expect(one.body.items).toHaveLength(100)
  expect(two.body.items).toHaveLength(15)
  expect(
    new Set([...one.body.items, ...two.body.items].map((u: { id: string }) => u.id)).size
  ).toBe(115)
})
it('adjusts coins atomically and handles retried requests without double credit', async () => {
  const input = { amount: 500, reason: 'QA gift coins', requestId: randomUUID() },
    url = '/admin/users/' + player.id + '/coins'
  const first = await post(url, input),
    again = await post(url, input)
  expect(first.status).toBe(200)
  expect(first.body.balance).toBe(500)
  expect(again.body.balance).toBe(500)
  expect(again.body.replayed).toBe(true)
  expect((await post(url, { ...input, amount: 600 })).status).toBe(409)
  expect(
    (await post(url, { amount: -501, reason: 'QA invalid balance', requestId: randomUUID() }))
      .status
  ).toBe(409)
  expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId: player.id } })).balance).toBe(
    500
  )
})
it('previews and gifts a collection, skips owned items and preserves equipped skins and coins', async () => {
  await prisma.ownedSkin.create({ data: { accountId: player.id, skinId: skinIds[0], paid: 100 } })
  await prisma.equippedSkin.create({
    data: { accountId: player.id, game: 'CHESS', skinId: skinIds[0], category: 'BOARD' }
  })
  const preview = await post('/admin/users/' + player.id + '/gifts/preview', { collection })
  expect(preview.body.added).toBe(2)
  expect(preview.body.skipped).toBe(1)
  const input = { skinIds, reason: 'QA full set gift', requestId: randomUUID() },
    url = '/admin/users/' + player.id + '/gifts'
  const one = await post(url, input),
    retry = await post(url, input)
  expect(one.status).toBe(200)
  expect(one.body.added).toBe(2)
  expect(retry.body.replayed).toBe(true)
  expect(await prisma.ownedSkin.count({ where: { accountId: player.id } })).toBe(3)
  expect(
    (
      await prisma.equippedSkin.findUniqueOrThrow({
        where: { accountId_game_category: { accountId: player.id, game: 'CHESS', category: 'BOARD' } }
      })
    ).skinId
  ).toBe(skinIds[0])
  expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId: player.id } })).balance).toBe(
    500
  )
  expect((await post(url, { ...input, skinIds: [skinIds[0]] })).status).toBe(409)
  expect(
    (await post('/admin/users/' + guest.id + '/gifts', { ...input, requestId: randomUUID() }))
      .status
  ).toBe(400)
  const bad = await post(url, { ...input, skinIds: [randomUUID()], requestId: randomUUID() })
  expect(bad.status).toBe(400)
})
it('does not expose other viewers equipped cosmetics', async () => {
  expect((await get('/cosmetics/appearance/' + player.id, modToken)).body.equipped).toEqual({})
  expect(
    (await get('/cosmetics/appearance/' + player.id, playerToken)).body.equipped.BOARD.id
  ).toBe(skinIds[0])
})
it('uses Bangkok date boundaries, excludes guests and returns zero-filled series', async () => {
  const period = adminPeriod({ range: 'custom', from: '2035-01-10', to: '2035-01-11' })
  expect(period.from.toISOString()).toBe('2035-01-09T17:00:00.000Z')
  expect(period.to.toISOString()).toBe('2035-01-11T17:00:00.000Z')
  for (const [i, createdAt] of [
    '2035-01-09T16:59:59.999Z',
    '2035-01-09T17:00:00.000Z',
    '2035-01-11T17:00:00.000Z'
  ].entries())
    await prisma.account.create({
      data: {
        username: prefix + '_date_' + i,
        displayName: prefix,
        isGuest: false,
        createdAt: new Date(createdAt)
      }
    })
  await prisma.account.create({
    data: {
      username: prefix + '_date_guest',
      displayName: prefix,
      isGuest: true,
      createdAt: period.from
    }
  })
  const stats = await get('/admin/stats?range=custom&from=2035-01-10&to=2035-01-11&game=CHESS')
  expect(stats.status).toBe(200)
  expect(stats.body.period.newUsers).toBe(1)
  expect(stats.body.series).toEqual([
    { date: '2035-01-10', users: 1, matches: 0, purchases: 0 },
    { date: '2035-01-11', users: 0, matches: 0, purchases: 0 }
  ])
  expect((await get('/admin/stats?range=custom&from=2035-02-31&to=2035-03-01')).status).toBe(400)
})
it('guards against stale report updates and retains the successful audit', async () => {
  const report = await prisma.report.create({
    data: { reporterId: player.id, targetId: guest.id, reason: 'QA report' }
  })
  const url = '/api/admin/reports/' + report.id,
    body = { status: 'REVIEWED', expectedStatus: 'OPEN', resolution: 'QA reviewed' }
  expect((await request(app).patch(url).auth(modToken, { type: 'bearer' }).send(body)).status).toBe(
    200
  )
  expect(
    (await request(app).patch(url).auth(adminToken, { type: 'bearer' }).send(body)).status
  ).toBe(409)
  expect(
    (await get('/admin/audit?targetId=' + report.id, modToken)).body.items.every(
      (i: { actorId: string }) => i.actorId === mod.id
    )
  ).toBe(true)
  await prisma.report.delete({ where: { id: report.id } })
})
it('redacts unfinished replay and validates season overlaps', async () => {
  const match = await prisma.matchRecord.create({
    data: {
      id: prefix + '_match',
      roomCode: 'QA1234',
      game: 'PICTIONARY',
      participants: [],
      config: { password: 'hidden' },
      finalState: { word: 'secret-answer' },
      actions: [{ word: 'secret-answer' }]
    }
  })
  const response = await get('/admin/matches/' + match.id)
  expect(response.body.finalState).toBeNull()
  expect(response.body.actions).toEqual([])
  expect(response.body.config).toEqual({})
  await prisma.matchRecord.delete({ where: { id: match.id } })
  const body = {
      name: 'QA ' + prefix,
      startsAt: '2037-01-01T00:00:00.000Z',
      endsAt: '2037-02-01T00:00:00.000Z'
    },
    season = await post('/admin/seasons', body)
  expect(season.status).toBe(200)
  expect((await post('/admin/seasons', body)).status).toBe(409)
  await prisma.season.delete({ where: { id: season.body.id } })
})
it('protects self roles and revokes the sessions of a banned player', async () => {
  expect(
    (
      await request(app)
        .patch('/api/admin/users/' + admin.id + '/role')
        .auth(adminToken, { type: 'bearer' })
        .send({ role: 'PLAYER', reason: 'QA attempt' })
    ).status
  ).toBe(403)
  expect(
    (await post('/admin/users/' + admin.id + '/ban', { days: 7, reason: 'QA protected' }, modToken))
      .status
  ).toBe(403)
  expect(
    (await post('/admin/users/' + player.id + '/ban', { days: 1, reason: 'QA ban' }, modToken))
      .status
  ).toBe(200)
  expect((await get('/me', playerToken)).status).toBe(401)
  expect(
    (await post('/admin/users/' + player.id + '/ban', { days: 0, reason: 'QA unban' }, modToken))
      .status
  ).toBe(200)
  expect((await get('/me', playerToken)).status).toBe(401)
})
