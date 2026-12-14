import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'

const TEST_OWNER_ID = '11111111-1111-4111-8111-111111111111'

beforeEach(async () => {
  await prisma.room.deleteMany()
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('US-01 /api/rooms REST CRUD', () => {
  it('US-01 AC1: POST /api/rooms trims the name, returns 201, and saves the room in SQLite', async () => {
    const res = await request(app)
      .post('/api/rooms')
      .set('X-Client-Id', TEST_OWNER_ID)
      .send({ name: '  Hội bạn tối thứ Sáu  ', game: 'CARO', visibility: 'PUBLIC' })

    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      id: expect.any(String),
      name: 'Hội bạn tối thứ Sáu',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    expect(await prisma.room.count()).toBe(1)

    const listRes = await request(app).get('/api/rooms')
    expect(listRes.status).toBe(200)
    expect(listRes.body).toHaveLength(1)
    expect(listRes.body[0].id).toBe(res.body.id)
  })

  it('US-01 AC2: GET /api/rooms/:id and PUT /api/rooms/:id read and update an existing room including 80-char boundary', async () => {
    const created = await prisma.room.create({
      data: { name: 'Phòng ban đầu', game: 'CARO', visibility: 'PUBLIC', ownerId: TEST_OWNER_ID }
    })

    const detailRes = await request(app).get(`/api/rooms/${created.id}`)
    expect(detailRes.status).toBe(200)
    expect(detailRes.body.name).toBe('Phòng ban đầu')

    const maxValidName = 'B'.repeat(80)
    const updateRes = await request(app)
      .put(`/api/rooms/${created.id}`)
      .set('X-Client-Id', TEST_OWNER_ID)
      .send({ name: maxValidName, game: 'PICTIONARY', visibility: 'PRIVATE' })

    expect(updateRes.status).toBe(200)
    expect(updateRes.body).toMatchObject({
      id: created.id,
      name: maxValidName,
      game: 'PICTIONARY',
      visibility: 'PRIVATE'
    })

    const savedInDb = await prisma.room.findUniqueOrThrow({ where: { id: created.id } })
    expect(savedInDb.name).toBe(maxValidName)
    expect(savedInDb.game).toBe('PICTIONARY')
    expect(savedInDb.visibility).toBe('PRIVATE')
  })

  it('US-01 AC3: POST and PUT return 400 { error } on empty/81-char names, invalid enums, or malformed JSON without changing DB', async () => {
    const existing = await prisma.room.create({
      data: { name: 'Phòng giữ nguyên', game: 'CARO', visibility: 'PUBLIC', ownerId: TEST_OWNER_ID }
    })

    const invalidPayloads = [
      { name: '   ', game: 'CARO', visibility: 'PUBLIC' },
      { name: 'A'.repeat(81), game: 'CARO', visibility: 'PUBLIC' },
      { name: 'Hợp lệ', game: 'CHECKERS', visibility: 'PUBLIC' },
      { name: 'Hợp lệ', game: 'CARO', visibility: 'SECRET' }
    ]

    for (const payload of invalidPayloads) {
      const postRes = await request(app)
        .post('/api/rooms')
        .set('X-Client-Id', TEST_OWNER_ID)
        .send(payload)
      expect(postRes.status).toBe(400)
      expect(postRes.body.error).toEqual(expect.any(String))
      expect(postRes.body.error.length).toBeGreaterThan(0)
    }

    const malformedRes = await request(app)
      .post('/api/rooms')
      .set('X-Client-Id', TEST_OWNER_ID)
      .set('Content-Type', 'application/json')
      .send('{"name":')
    expect(malformedRes.status).toBe(400)
    expect(malformedRes.body.error).toEqual(expect.any(String))

    const badPutRes = await request(app)
      .put(`/api/rooms/${existing.id}`)
      .set('X-Client-Id', TEST_OWNER_ID)
      .send({ name: '', game: 'CARO', visibility: 'PUBLIC' })
    expect(badPutRes.status).toBe(400)

    const allRooms = await prisma.room.findMany()
    expect(allRooms).toHaveLength(1)
    expect(allRooms[0]?.name).toBe('Phòng giữ nguyên')
  })

  it('US-01 AC4 & AC5: DELETE removes room (204) and GET/PUT/DELETE for non-existent ID return 404 { error }', async () => {
    const created = await prisma.room.create({
      data: {
        name: 'Phòng sắp xóa',
        game: 'PICTIONARY',
        visibility: 'PUBLIC',
        ownerId: TEST_OWNER_ID
      }
    })

    const deleteRes = await request(app)
      .delete(`/api/rooms/${created.id}`)
      .set('X-Client-Id', TEST_OWNER_ID)
    expect(deleteRes.status).toBe(204)
    expect(await prisma.room.count()).toBe(0)

    const missingGet = await request(app).get(`/api/rooms/${created.id}`)
    expect(missingGet.status).toBe(404)
    expect(missingGet.body.error).toMatch(/không tìm thấy/i)

    const missingPut = await request(app)
      .put(`/api/rooms/${created.id}`)
      .set('X-Client-Id', TEST_OWNER_ID)
      .send({ name: 'Phòng mới', game: 'CARO', visibility: 'PUBLIC' })
    expect(missingPut.status).toBe(404)
    expect(missingPut.body.error).toMatch(/không tìm thấy/i)

    const missingDelete = await request(app)
      .delete(`/api/rooms/${created.id}`)
      .set('X-Client-Id', TEST_OWNER_ID)
    expect(missingDelete.status).toBe(404)
  })
})
