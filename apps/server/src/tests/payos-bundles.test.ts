import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { buildMockWebhook, mockChecksumKey } from '../modules/payments/payos.client.js'

const prefix = 'pay_' + randomUUID().slice(0, 8)
let accountId = '', token = '', adminId = '', adminToken = '', bundleId = '', xqBundleId = ''
const chessCategories = ['BOARD', 'PIECES', 'MOVE_EFFECT', 'CAPTURE_EFFECT', 'SOUND', 'BOARD_FRAME', 'PLAYER_FRAME']
const xqCategories = ['XQ_BOARD', 'XQ_PIECES', 'XQ_MOVE_EFFECT', 'XQ_CAPTURE_EFFECT', 'XQ_SOUND', 'XQ_BOARD_FRAME', 'XQ_PLAYER_FRAME']
const chessSkins: Array<{ id: string; category: string }> = []
const xqSkins: Array<{ id: string; category: string }> = []
let orderId = '', orderCode = ''

async function makeAccount(suffix: string, role = 'PLAYER') {
  const account = await prisma.account.create({ data: { username: prefix + suffix, displayName: prefix + suffix, isGuest: false, role } })
  const value = randomBytes(32).toString('hex')
  await prisma.session.create({ data: { accountId: account.id, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + 3600000) } })
  return { id: account.id, token: value }
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

beforeAll(async () => {
  const main = await makeAccount('main'); accountId = main.id; token = main.token
  const admin = await makeAccount('admin', 'ADMIN'); adminId = admin.id; adminToken = admin.token
  await prisma.wallet.create({ data: { accountId, balance: 0 } })
  for (const category of chessCategories) {
    const skin = await prisma.skinItem.create({ data: { slug: `${prefix}-${category.toLowerCase()}`, name: prefix + category, category, game: 'CHESS', price: 100, sellIndividually: false, theme: {} } })
    chessSkins.push(skin)
  }
  for (const category of xqCategories) {
    const skin = await prisma.skinItem.create({ data: { slug: `${prefix}-${category.toLowerCase()}`, name: prefix + category, category, game: 'XIANGQI', price: 100, sellIndividually: false, theme: {} } })
    xqSkins.push(skin)
  }
  const bundle = await prisma.skinBundle.create({
    data: { slug: prefix + '-chess', game: 'CHESS', name: 'Bundle Test', price: 400, rarity: 'EPIC', items: { create: chessSkins.map(s => ({ skinId: s.id, category: s.category, weight: 1 })) } }
  })
  bundleId = bundle.id
  const xqBundle = await prisma.skinBundle.create({
    data: { slug: prefix + '-xq', game: 'XIANGQI', name: 'Bundle XQ', price: 400, rarity: 'EPIC', items: { create: xqSkins.map(s => ({ skinId: s.id, category: s.category, weight: 1 })) } }
  })
  xqBundleId = xqBundle.id
  await request(app).get('/api/payments/packages').expect(200)
})
afterAll(async () => {
  if (accountId) await prisma.account.delete({ where: { id: accountId } }).catch(() => undefined)
  if (adminId) await prisma.account.delete({ where: { id: adminId } }).catch(() => undefined)
  await prisma.skinBundle.deleteMany({ where: { slug: { startsWith: prefix } } })
  await prisma.skinItem.deleteMany({ where: { slug: { startsWith: prefix } } })
})

describe('PayOS topup packages and settlement', () => {
  it('lists the six fixed packages at 10.000đ = 80 xu', async () => {
    const res = await request(app).get('/api/payments/packages').expect(200)
    expect(res.body.packages.map((p: { amountVnd: number; coins: number }) => [p.amountVnd, p.coins])).toEqual([
      [10000, 80], [20000, 160], [50000, 400], [100000, 800], [200000, 1600], [500000, 4000]
    ])
  })

  it('creates one pending order idempotently and rejects client-supplied amounts', async () => {
    const requestId = randomUUID()
    const first = await request(app).post('/api/payments/topups').set(auth(token)).send({ packageId: 'vnd-10000', requestId }).expect(200)
    orderId = first.body.id; orderCode = first.body.orderCode
    expect(first.body).toMatchObject({ amountVnd: 10000, coins: 80, status: 'PENDING' })
    expect(first.body.checkoutUrl).toContain('mockPay=1')
    const replay = await request(app).post('/api/payments/topups').set(auth(token)).send({ packageId: 'vnd-10000', requestId }).expect(200)
    expect(replay.body.id).toBe(orderId)
    expect(replay.body.orderCode).toBe(orderCode)
    await request(app).post('/api/payments/topups').set(auth(token)).send({ packageId: 'vnd-20000', requestId }).expect(409)
    await request(app).post('/api/payments/topups').set(auth(token)).send({ packageId: 'vnd-10000', requestId: randomUUID(), amount: 1, coins: 99999 }).expect(400)
    expect(await prisma.topupOrder.count({ where: { accountId } })).toBe(1)
  })

  it('does not credit on a bad signature, then credits exactly once on a valid webhook', async () => {
    const good = buildMockWebhook({ orderCode: Number(orderCode), amount: 10000, currency: 'VND', paymentLinkId: `mock-${orderCode}`, reference: 'bank-ref-1', code: '00' })
    const bad = { ...good, signature: '0'.repeat(64) }
    await request(app).post('/api/payments/payos/webhook').send(bad).expect(401)
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(0)

    const res = await request(app).post('/api/payments/payos/webhook').send(good).expect(200)
    expect(res.body.result).toBe('CREDITED')
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(80)

    // Exact replay and a second webhook with a new reference must not credit again.
    await request(app).post('/api/payments/payos/webhook').send(good).expect(200)
    const second = buildMockWebhook({ orderCode: Number(orderCode), amount: 10000, currency: 'VND', paymentLinkId: `mock-${orderCode}`, reference: 'bank-ref-2', code: '00' })
    const again = await request(app).post('/api/payments/payos/webhook').send(second).expect(200)
    expect(again.body.result).toBe('ALREADY_CREDITED')
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(80)
    expect(await prisma.walletTransaction.count({ where: { accountId, kind: 'TOPUP' } })).toBe(1)
    const mine = await request(app).get(`/api/payments/topups/${orderId}`).set(auth(token)).expect(200)
    expect(mine.body).toMatchObject({ status: 'PAID', coins: 80 })
    expect(mine.body.creditedAt).toBeTruthy()
  })

  it('puts a wrong-amount payment into review without crediting', async () => {
    const created = await request(app).post('/api/payments/topups').set(auth(token)).send({ packageId: 'vnd-20000', requestId: randomUUID() }).expect(200)
    const body = buildMockWebhook({ orderCode: Number(created.body.orderCode), amount: 19999, currency: 'VND', paymentLinkId: `mock-${created.body.orderCode}`, reference: 'bank-ref-wrong', code: '00' }, mockChecksumKey())
    const res = await request(app).post('/api/payments/payos/webhook').send(body).expect(200)
    expect(res.body.result).toBe('REVIEW_REQUIRED')
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(80)
    expect((await prisma.topupOrder.findUniqueOrThrow({ where: { id: created.body.id } })).status).toBe('REVIEW_REQUIRED')
  })

  it('does not let one player read another account top-up order', async () => {
    const other = await makeAccount('other')
    await request(app).get(`/api/payments/topups/${orderId}`).set(auth(other.token)).expect(404)
    await prisma.account.delete({ where: { id: other.id } })
  })
})

describe('skin bundles', () => {
  it('blocks buying a bundle component individually', async () => {
    await request(app).post('/api/cosmetics/purchase').set(auth(token)).send({ skinId: chessSkins[0].id }).expect(409)
  })

  it('quotes completion price from already-owned parts and purchases atomically', async () => {
    // Legacy: owns 4 of 7 parts.
    await prisma.ownedSkin.createMany({ data: chessSkins.slice(0, 4).map(s => ({ accountId, skinId: s.id, paid: 100 })) })
    await prisma.wallet.update({ where: { accountId }, data: { balance: 500 } })
    const quote = await request(app).post(`/api/cosmetics/bundles/${bundleId}/quote`).set(auth(token)).send({}).expect(200)
    expect(quote.body).toMatchObject({ listPrice: 400, alreadyOwnedCount: 4, missingCount: 3, payable: 172, owned: false })
    expect(quote.body.missingCoins).toBe(0)

    const purchaseRequest = randomUUID()
    const bought = await request(app).post(`/api/cosmetics/bundles/${bundleId}/purchase`).set(auth(token)).send({ requestId: purchaseRequest }).expect(200)
    expect(bought.body).toMatchObject({ alreadyOwned: false, paid: 172, balance: 328 })
    expect(await prisma.ownedSkin.count({ where: { accountId, skinId: { in: chessSkins.map(s => s.id) } } })).toBe(7)
    expect(await prisma.ownedBundle.findUnique({ where: { accountId_bundleId: { accountId, bundleId } } })).toMatchObject({ source: 'PURCHASE' })
    expect(await prisma.bundlePurchase.count({ where: { accountId, bundleId } })).toBe(1)
    expect(await prisma.walletTransaction.count({ where: { accountId, kind: 'BUNDLE_PURCHASE' } })).toBe(1)

    const replay = await request(app).post(`/api/cosmetics/bundles/${bundleId}/purchase`).set(auth(token)).send({ requestId: purchaseRequest }).expect(200)
    expect(replay.body.replayed).toBe(true)
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(328)
    const again = await request(app).post(`/api/cosmetics/bundles/${bundleId}/purchase`).set(auth(token)).send({ requestId: randomUUID() }).expect(200)
    expect(again.body.alreadyOwned).toBe(true)
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(328)
  })

  it('refuses purchase when coins are missing and grants nothing', async () => {
    const other = await makeAccount('poor')
    await prisma.wallet.create({ data: { accountId: other.id, balance: 10 } })
    const quote = await request(app).post(`/api/cosmetics/bundles/${bundleId}/quote`).set(auth(other.token)).send({}).expect(200)
    expect(quote.body.missingCoins).toBe(390)
    await request(app).post(`/api/cosmetics/bundles/${bundleId}/purchase`).set(auth(other.token)).send({ requestId: randomUUID() }).expect(409)
    expect(await prisma.ownedBundle.count({ where: { accountId: other.id, bundleId } })).toBe(0)
    await prisma.account.delete({ where: { id: other.id } })
  })

  it('equips a whole bundle per game without touching the other game', async () => {
    const equipped = await request(app).post(`/api/cosmetics/bundles/${bundleId}/equip`).set(auth(token)).send({}).expect(200)
    expect(Object.keys(equipped.body).sort()).toEqual([...chessCategories].sort())
    // Grant the xiangqi bundle as admin, equip it, and confirm chess loadout is untouched.
    await request(app).post(`/api/admin/bundles/${xqBundleId}/grant`).set(auth(adminToken)).send({ accountId }).expect(200)
    const xq = await request(app).post(`/api/cosmetics/bundles/${xqBundleId}/equip`).set(auth(token)).send({}).expect(200)
    expect(Object.keys(xq.body).sort()).toEqual([...xqCategories].sort())
    const rows = await prisma.equippedSkin.findMany({ where: { accountId } })
    expect(rows.filter(r => r.game === 'CHESS')).toHaveLength(7)
    expect(rows.filter(r => r.game === 'XIANGQI')).toHaveLength(7)
    const chessRows = rows.filter(r => r.game === 'CHESS')
    expect(new Set(chessRows.map(r => r.skinId))).toEqual(new Set(chessSkins.map(s => s.id)))
    // Cross-game equip is rejected.
    await request(app).put('/api/cosmetics/loadout').set(auth(token)).send({ game: 'CHESS', items: [{ category: 'XQ_BOARD', skinId: xqSkins[0].id }] }).expect(400)
  })

  it('backfills legacy full-set owners as bundle owners for free', async () => {
    const legacy = await makeAccount('legacy')
    await prisma.ownedSkin.createMany({ data: chessSkins.map(s => ({ accountId: legacy.id, skinId: s.id, paid: 100 })) })
    const res = await request(app).get('/api/cosmetics/bundles?game=CHESS').set(auth(legacy.token)).expect(200)
    const found = res.body.bundles.find((b: { id: string }) => b.id === bundleId)
    expect(found).toMatchObject({ owned: true, ownedCount: 7, completionPrice: 0 })
    expect(await prisma.ownedBundle.findUnique({ where: { accountId_bundleId: { accountId: legacy.id, bundleId } } })).toMatchObject({ source: 'LEGACY' })
    expect(await prisma.walletTransaction.count({ where: { accountId: legacy.id } })).toBe(0)
    await prisma.account.delete({ where: { id: legacy.id } })
  })
})
