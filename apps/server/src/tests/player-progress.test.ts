import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { playerProgress } from '../modules/users/services/progress.service.js'

it('counts completed days at Vietnam midnight, preserves yesterday’s streak and scopes XP to the current player', async () => {
  const guest = await request(app).post('/api/auth/guest').send({}).expect(200)
  const cookie = guest.headers['set-cookie'][0].split(';')[0]
  const accountId = guest.body.id
  const ids: string[] = []
  try {
    await prisma.rating.create({ data: { accountId, game: 'CHESS', played: 2, wins: 1, draws: 1 } })
    await prisma.achievement.create({ data: { accountId, key: 'FIRST_MATCH' } })
    for (const [time, status] of [['2026-12-11T16:59:59Z', 'FINISHED'], ['2026-12-11T17:00:00Z', 'FINISHED'], ['2026-12-12T17:00:00Z', 'ABORTED']]) {
      const id = randomUUID()
      ids.push(id)
      await prisma.matchRecord.create({ data: { id, status, roomCode: 'ABCD23', game: 'CHESS', endedAt: new Date(time),
        memberships: { create: { accountId } }, participants: [], config: {} } })
    }
    const snapshot = await playerProgress(prisma, accountId, new Date('2026-12-13T04:00:00Z'))
    expect(snapshot).toMatchObject({ played: 2, wins: 1, xp: 50, level: 1, current: 2, best: 2 })
    expect(snapshot.days.slice(-3).map(day => day.played)).toEqual([1, 1, 0])
    expect((await playerProgress(prisma, accountId, new Date('2026-12-13T17:00:00Z'))).current).toBe(0)
    const response = await request(app).get('/api/me/progress').set('Cookie', cookie).expect(200)
    expect(response.body.xp).toBe(50)
    await request(app).get('/api/me/progress?accountId=' + randomUUID()).set('Cookie', cookie).expect(400)
    await request(app).get('/api/me/progress').expect(401)
  } finally {
    await prisma.matchRecord.deleteMany({ where: { id: { in: ids } } })
    await prisma.account.delete({ where: { id: accountId } })
  }
})
