import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'

const prefix = 'loadout_' + randomUUID().slice(0, 8)
let accountId = '', token = ''
const skins: { id: string; category: string }[] = []
const put = (items: unknown) => request(app).put('/api/cosmetics/loadout').auth(token, { type: 'bearer' }).send({ items })
beforeAll(async () => {
  const account = await prisma.account.create({ data: { username: prefix, displayName: prefix, isGuest: false } })
  accountId = account.id; token = randomBytes(32).toString('hex')
  await prisma.session.create({ data: { accountId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3600000) } })
  for (const category of ['BOARD', 'PIECES', 'PLAYER_FRAME', 'XQ_BOARD']) {
    const skin = await prisma.skinItem.create({ data: { slug: prefix + category, name: prefix, category, price: 100, theme: {} } })
    skins.push(skin)
  }
  await prisma.ownedSkin.createMany({ data: [skins[0], skins[1], skins[3]].map(skin => ({ accountId, skinId: skin.id, paid: 0 })) })
  await prisma.wallet.create({ data: { accountId, balance: 500 } })
})
afterAll(async () => {
  if (accountId) await prisma.account.delete({ where: { id: accountId } })
  await prisma.skinItem.deleteMany({ where: { slug: { startsWith: prefix } } })
})
it('saves a set atomically, keeps untouched slots, and does not charge coins', async () => {
  const result = await put(skins.slice(0, 2).map(skin => ({ category: skin.category, skinId: skin.id })))
  expect(result.status).toBe(200)
  expect(Object.keys(result.body).sort()).toEqual(['BOARD', 'PIECES'])
  const single = await put([{ category: 'BOARD', skinId: null }])
  expect(single.status).toBe(200)
  expect(single.body.BOARD).toBeUndefined()
  expect(single.body.PIECES.id).toBe(skins[1].id)
  expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId } })).balance).toBe(500)
  expect(await prisma.walletTransaction.count({ where: { accountId } })).toBe(0)
})
it('rejects unowned items and category mismatches without partially applying changes', async () => {
  const invalid = await put([{ category: 'PIECES', skinId: null }, { category: 'PLAYER_FRAME', skinId: skins[2].id }])
  expect(invalid.status).toBe(403)
  expect((await prisma.equippedSkin.findUniqueOrThrow({ where: { accountId_game_category: { accountId, game: 'CHESS', category: 'PIECES' } } })).skinId).toBe(skins[1].id)
  const mismatch = await put([{ category: 'PIECES', skinId: null }, { category: 'BOARD', skinId: skins[1].id }])
  expect(mismatch.status).toBe(400)
  expect(await prisma.equippedSkin.count({ where: { accountId } })).toBe(1)
})
it('rejects duplicate slots and unauthenticated requests, then clears all slots together', async () => {
  expect((await put([{ category: 'BOARD', skinId: skins[0].id }, { category: 'BOARD', skinId: null }])).status).toBe(400)
  expect((await request(app).put('/api/cosmetics/loadout').send({ items: [] })).status).toBe(401)
  expect((await put([{ category: 'BOARD', skinId: null }, { category: 'PIECES', skinId: null }])).body).toEqual({})
})
it('keeps the xiangqi slot independent from the chess slots', async () => {
  const xq = skins[3]
  await put([{ category: 'PIECES', skinId: skins[1].id }, { category: 'XQ_BOARD', skinId: xq.id }])
  await put([{ category: 'PIECES', skinId: null }])
  const equipped = await prisma.equippedSkin.findMany({ where: { accountId } })
  expect(equipped.map(entry => entry.category)).toEqual(['XQ_BOARD'])
  await put([{ category: 'XQ_BOARD', skinId: null }])
  expect(await prisma.equippedSkin.count({ where: { accountId } })).toBe(0)
})
