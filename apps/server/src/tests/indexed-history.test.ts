import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'

const accountIds: string[] = [],
  matchIds: string[] = [],
  partyIds: string[] = []
let cookie = '',
  accountId = '',
  otherId = ''
beforeAll(async () => {
  const guest = await request(app).post('/api/auth/guest').send({})
  cookie = guest.headers['set-cookie'][0].split(';')[0]
  accountId = guest.body.id
  const other = await prisma.account.create({ data: { displayName: 'Other history player' } })
  otherId = other.id
  accountIds.push(accountId, otherId)
})
afterAll(async () => {
  await prisma.party.deleteMany({ where: { id: { in: partyIds } } })
  await prisma.matchRecord.deleteMany({ where: { id: { in: matchIds } } })
  await prisma.account.deleteMany({ where: { id: { in: accountIds } } })
  await prisma.$disconnect()
})

describe('Indexed history and party memberships', () => {
  it('finds personal matches older than 300 global matches and paginates tied timestamps without duplicates', async () => {
    const own = Array.from({ length: 4 }, () => randomUUID())
      .sort()
      .reverse()
    const global = Array.from({ length: 305 }, () => randomUUID())
    matchIds.push(...own, ...global)
    const endedAt = new Date('2026-01-01T00:00:00Z')
    await prisma.matchRecord.createMany({
      data: [
        ...own.map((id) => ({ id, endedAt, owner: accountId })),
        ...global.map((id) => ({ id, endedAt: new Date('2026-02-01T00:00:00Z'), owner: otherId }))
      ].map((row) => ({
        id: row.id,
        endedAt: row.endedAt,
        roomCode: 'ABC234',
        game: 'CARO',
        mode: 'CASUAL',
        status: 'FINISHED',
        participants: [{ accountId: row.owner, nickname: 'Test', socketId: 'test' }],
        config: { visibility: 'PRIVATE' },
        result: { winners: [], draw: true, reason: 'TEST' }
      }))
    })
    await prisma.matchParticipant.createMany({
      data: [
        ...own.map((matchId) => ({ matchId, accountId })),
        ...global.map((matchId) => ({ matchId, accountId: otherId }))
      ]
    })
    const first = await request(app).get('/api/matches?page=1&limit=2').set('Cookie', cookie)
    expect(first.status).toBe(200)
    expect(first.body.items.map((row: { id: string }) => row.id)).toEqual(own.slice(0, 2))
    const second = await request(app)
      .get('/api/matches?page=1&limit=2&before=' + first.body.nextCursor)
      .set('Cookie', cookie)
    expect(second.body.items.map((row: { id: string }) => row.id)).toEqual(own.slice(2))
    expect(second.body.nextCursor).toBeNull()
    expect(
      (
        await request(app)
          .get('/api/matches?page=1&before=' + global[0])
          .set('Cookie', cookie)
      ).status
    ).toBe(400)
    expect(
      (
        await request(app)
          .get('/api/matches/' + global[0])
          .set('Cookie', cookie)
      ).status
    ).toBe(404)
  })
  it('finds membership beyond 500 parties, prevents multiple parties and transfers host atomically on leave', async () => {
    const ownParty = await request(app).post('/api/parties').set('Cookie', cookie).send({})
    expect(ownParty.status).toBe(200)
    partyIds.push(ownParty.body.id)
    await prisma.party.update({
      where: { id: ownParty.body.id },
      data: { updatedAt: new Date('2020-01-01') }
    })
    const fillerAccounts = Array.from({ length: 505 }, () => randomUUID())
    accountIds.push(...fillerAccounts)
    await prisma.account.createMany({
      data: fillerAccounts.map((id) => ({ id, displayName: 'Party fixture' }))
    })
    const fillerParties = fillerAccounts.map((id, index) => ({
      id: randomUUID(),
      code: index.toString(16).padStart(8, '0').toUpperCase(),
      hostId: id,
      members: [id]
    }))
    partyIds.push(...fillerParties.map((row) => row.id))
    await prisma.party.createMany({ data: fillerParties })
    await prisma.partyMember.createMany({
      data: fillerParties.map((row) => ({ partyId: row.id, accountId: row.hostId }))
    })
    const mine = await request(app).get('/api/parties/mine').set('Cookie', cookie)
    expect(mine.body.code).toBe(ownParty.body.code)
    expect((await request(app).post('/api/parties').set('Cookie', cookie).send({})).status).toBe(
      409
    )
    const other = await request(app).post('/api/auth/guest').send({})
    const otherCookie = other.headers['set-cookie'][0].split(';')[0]
    accountIds.push(other.body.id)
    expect(
      (
        await request(app)
          .post('/api/parties/' + ownParty.body.code + '/join')
          .set('Cookie', otherCookie)
          .send({})
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .post('/api/parties/' + fillerParties[0].code + '/join')
          .set('Cookie', otherCookie)
          .send({})
      ).status
    ).toBe(409)
    expect(
      (
        await request(app)
          .delete('/api/parties/' + ownParty.body.code)
          .set('Cookie', cookie)
      ).status
    ).toBe(200)
    const transferred = await request(app).get('/api/parties/mine').set('Cookie', otherCookie)
    expect(transferred.body.hostId).toBe(other.body.id)
    expect(transferred.body.members).toEqual([other.body.id])
    expect((await request(app).get('/api/parties/mine').set('Cookie', cookie)).body).toBeNull()
  })
})
