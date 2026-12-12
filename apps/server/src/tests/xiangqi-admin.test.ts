import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { Game } from '@prisma/client'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'

it('lets admins toggle Xiangqi alongside the other games and records an authorized catalog change', async () => {
  const previous = await prisma.platformConfig.findUnique({ where: { key: 'enabledGames' } })
  const accounts = await Promise.all(['ADMIN', 'MODERATOR'].map(role => prisma.account.create({
    data: { username: `xq_admin_${randomUUID().replaceAll('-', '')}`, displayName: role, role, isGuest: false }
  })))
  const tokens = accounts.map(() => randomBytes(32).toString('hex'))
  await Promise.all(accounts.map((account, index) => prisma.session.create({
    data: { accountId: account.id, tokenHash: hashToken(tokens[index]), expiresAt: new Date(Date.now() + 60000) }
  })))
  const save = (games: string[], token = tokens[0]) => request(app)
    .patch('/api/admin/catalog').auth(token, { type: 'bearer' }).send({ games })
  const read = async () => (await prisma.platformConfig.findUniqueOrThrow({ where: { key: 'enabledGames' } })).value
  try {
    const games = Object.values(Game)
    expect(games).toContain('XIANGQI')
    expect((await save(games)).status).toBe(200)
    expect(await read()).toEqual(games)
    const others = games.filter(game => game !== 'XIANGQI')
    expect((await save(others, tokens[1])).status).toBe(403)
    expect(await read()).toEqual(games)
    expect((await save(others)).status).toBe(200)
    expect(await read()).toEqual(others)
    expect((await save(games)).status).toBe(200)
    const audit = await prisma.auditLog.findMany({ where: { actorId: accounts[0].id, action: 'GAME_CATALOG_UPDATE' } })
    expect(audit).toHaveLength(3)
    expect(audit.some(entry => JSON.stringify(entry.details).includes('XIANGQI'))).toBe(true)
    expect(await prisma.auditLog.count({ where: { actorId: accounts[1].id } })).toBe(0)
  } finally {
    if (previous) await prisma.platformConfig.upsert({ where: { key: previous.key }, create: previous, update: { value: previous.value! } })
    else await prisma.platformConfig.deleteMany({ where: { key: 'enabledGames' } })
    await prisma.auditLog.deleteMany({ where: { actorId: { in: accounts.map(account => account.id) } } })
    await prisma.account.deleteMany({ where: { id: { in: accounts.map(account => account.id) } } })
  }
})
