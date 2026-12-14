import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'

const client = request.agent(app)
const path = '/api/notifications'
const readAll = `${path}/read-all`
let accountId: string, otherId: string

beforeAll(async () => {
  const guest = await client.post('/api/auth/guest').send({}).expect(200)
  accountId = guest.body.id
  otherId = (await prisma.account.create({ data: { displayName: 'Người nhận khác' } })).id
})

const clearNotices = () => prisma.notification.deleteMany({ where: { accountId: { in: [accountId, otherId] } } })
beforeEach(async () => {
  await clearNotices()
})
afterAll(async () => {
  await clearNotices()
  await prisma.account.deleteMany({ where: { id: { in: [accountId, otherId] } } })
  await prisma.$disconnect()
})

describe('Notification center', () => {
  it('filters before the page limit and localizes stored achievement keys', async () => {
    const early = await prisma.notification.create({
      data: { accountId, text: 'Thành tích mới: FIRST_WIN', createdAt: new Date(0) }
    })
    await prisma.notification.createMany({
      data: Array.from({ length: 50 }, () => ({ accountId, text: 'Đã xem', readAt: new Date() }))
    })
    await prisma.notification.create({ data: { accountId: otherId, text: 'Riêng tư' } })

    const latest = await client.get(path).expect(200)
    expect(latest.body).toHaveLength(50)
    const unread = await client.get(`${path}?unread=true`).expect(200)
    expect(unread.body).toEqual([{
      id: early.id,
      readAt: null,
      createdAt: early.createdAt.toISOString(),
      text: 'Thành tích mới: Chiến thắng đầu tiên',
      payload: { kind: 'ACHIEVEMENT', key: 'FIRST_WIN' }
    }])
  })

  it('marks all unread rows for the caller once, including rows beyond the first page', async () => {
    const previous = new Date('2024-01-01T00:00:00Z')
    const seen = await prisma.notification.create({ data: { accountId, text: 'Cũ', readAt: previous } })
    const other = await prisma.notification.create({ data: { accountId: otherId, text: 'Khác' } })
    await prisma.notification.createMany({
      data: Array.from({ length: 51 }, () => ({ accountId, text: 'Chưa xem' }))
    })

    await client.patch(readAll).send({}).expect(200, { ok: true, count: 51 })
    await client.patch(readAll).send({}).expect(200, { ok: true, count: 0 })
    await client.get(`${path}?unread=true`).expect(200, [])
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: seen.id } })).readAt).toEqual(previous)
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt).toBeNull()
  })

  it('rejects invalid filters and unexpected write fields before changing any rows', async () => {
    const notice = await prisma.notification.create({ data: { accountId, text: 'Mới' } })
    await request(app).patch(readAll).send({}).expect(401)
    await client.get(`${path}?unread=yes`).expect(400)
    await client.get(`${path}?accountId=${otherId}`).expect(400)
    await client.patch(readAll).send({ accountId: otherId }).expect(400)
    await client.patch(readAll).send([]).expect(400)
    await client.patch(`${readAll}?all=true`).send({}).expect(400)
    await client.patch(`${path}/invalid`).send({}).expect(400)
    await client.patch(`${path}/${notice.id}`).send({ readAt: null }).expect(400)
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: notice.id } })).readAt).toBeNull()
  })

  it('keeps single-message reads scoped and preserves the first read time', async () => {
    const own = await prisma.notification.create({ data: { accountId, text: 'Của tôi' } })
    const other = await prisma.notification.create({ data: { accountId: otherId, text: 'Khác' } })
    await client.patch(`${path}/${other.id}`).send({}).expect(200)
    await client.patch(`${path}/${own.id}`).send({}).expect(200, { ok: true })
    const read = await prisma.notification.findUniqueOrThrow({ where: { id: own.id } })
    expect(read.readAt).toBeInstanceOf(Date)
    await client.patch(`${path}/${own.id}`).send({}).expect(200)
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: own.id } })).readAt).toEqual(read.readAt)
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt).toBeNull()
  })
})
