import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'

const viewer = request.agent(app)
const accounts: string[] = []
const ranked = [randomUUID(), randomUUID()].sort().reverse()
const casual = randomUUID(), chess = randomUUID(), other = randomUUID(), active = randomUUID()
const ids = [...ranked, casual, chess, other, active]

beforeAll(async () => {
  const guest = await viewer.post('/api/auth/guest').send({})
  const outsider = await prisma.account.create({ data: { displayName: 'Other player' } })
  accounts.push(guest.body.id, outsider.id)
  const tied = new Date('2026-02-01T12:00:00Z')
  const newer = new Date('2026-02-02T12:00:00Z')
  await prisma.matchRecord.createMany({
    data: ids.map((id) => ({
      id,
      roomCode: 'ABC234',
      game: id === chess ? 'CHESS' : 'XIANGQI',
      xiangqiVariant: id === chess ? null : 'HIDDEN',
      mode: id === casual ? 'CASUAL' : 'RANKED',
      status: id === active ? 'IN_GAME' : 'FINISHED',
      endedAt: id === active ? null : ranked.includes(id) ? tied : newer,
      participants: [],
      config: { visibility: 'PRIVATE' }
    }))
  })
  await prisma.matchParticipant.createMany({
    data: ids.map((matchId) => ({
      matchId,
      accountId: matchId === other ? outsider.id : guest.body.id
    }))
  })
})

afterAll(async () => {
  await prisma.matchRecord.deleteMany({ where: { id: { in: ids } } })
  await prisma.account.deleteMany({ where: { id: { in: accounts } } })
  await prisma.$disconnect()
})

it('filters by game or mode independently and keeps the legacy array response', async () => {
  const game = await viewer.get('/api/matches?game=XIANGQI').expect(200)
  expect(game.body.map((row: { id: string }) => row.id)).toEqual([casual, ...ranked])
  const mode = await viewer.get('/api/matches?page=1&mode=RANKED').expect(200)
  expect(mode.body.items.map((row: { id: string }) => row.id)).toEqual([chess, ...ranked])
  const empty = await viewer.get('/api/matches?page=1&game=CARO').expect(200)
  expect(empty.body).toEqual({ items: [], nextCursor: null })
})

it('applies both filters before limiting and paginates tied results within the viewer’s history', async () => {
  const path = '/api/matches?page=1&game=XIANGQI&mode=RANKED&limit=1'
  const first = await viewer.get(path).expect(200)
  expect(first.body).toEqual({
    items: [expect.objectContaining({ id: ranked[0], xiangqiVariant: 'HIDDEN' })],
    nextCursor: ranked[0]
  })
  const second = await viewer.get(path).query({ before: first.body.nextCursor }).expect(200)
  expect(second.body).toEqual({ items: [expect.objectContaining({ id: ranked[1] })], nextCursor: null })
  for (const before of [chess, casual, active, other]) {
    const response = await viewer.get(path).query({ before }).expect(400)
    expect(response.body.code).toBe('INVALID_CURSOR')
  }
})

it.each(['game=UNKNOWN', 'mode=AI', 'game=CARO&game=CHESS', 'mode=RANKED&foo=1'])(
  'rejects invalid history parameters %s',
  async (query) => {
    await viewer.get('/api/matches?' + query).expect(400)
  }
)
