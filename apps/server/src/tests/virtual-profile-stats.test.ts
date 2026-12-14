import { randomBytes, randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it } from 'vitest'
import { createApp } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { CONFIG_KEY, configSchema, defaults } from '../modules/rooms/services/virtual-config.js'

if (!process.env.DATABASE_URL?.startsWith('file:')) throw new Error('Virtual profile tests require SQLite')

it('counts each finished match once for the named host and exposes the results only to admins', async () => {
  const app = createApp(prisma)
  const url = '/api/admin/virtual-rooms/profile-stats'
  const token = randomBytes(32).toString('hex')
  const read = () => request(app).get(url).auth(token, { type: 'bearer' })
  const where = { key: CONFIG_KEY }
  const saved = await prisma.platformConfig.findUnique({ where })
  const profileId = randomUUID(), idleId = randomUUID()
  const value = configSchema.parse({ ...defaults(0, 0, []), profiles: [
    { id: profileId, name: 'Kỳ thủ', game: 'CHESS', elo: 1500, enabled: true },
    { id: idleId, name: 'Kỳ thủ', game: 'CHESS', elo: 1500, enabled: false }
  ] })
  const matchIds: string[] = []
  const account = await prisma.account.create({ data: {
    displayName: 'Profile stats', role: 'MODERATOR', isGuest: false,
    sessions: { create: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3600000) } }
  } })
  try {
    await prisma.platformConfig.upsert({ where, create: { ...where, value }, update: { value } })
    await request(app).get(url).expect(401)
    await read().expect(403)
    await prisma.account.update({ where: { id: account.id }, data: { role: 'ADMIN' } })
    await read().query({ extra: 'unexpected' }).expect(400)

    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'host', nickname: 'Kỳ thủ', name: 'Exhibition',
      game: 'CHESS', visibility: 'PUBLIC', settings: { botPractice: true } })
    room.virtualRoom = room.virtualBotVsBot = true
    room.virtualProfileId = profileId
    room.players[0].isBot = true
    store.addChessBot(room, 1500).ready = true
    room.players.reverse() // The guest plays white. Only the black host has a profile.
    const zero = { wins: 0, draws: 0, losses: 0, total: 0, lastPlayedAt: null }
    for (const winner of ['w', 'DRAW', 'b'] as const) {
      expect(store.startGame({ socketId: room.hostSocketId, code: room.code }).ok).toBe(true)
      matchIds.push(room.matchId!)
      await persistMatch(prisma, room)
      if (winner === 'w') expect((await read().expect(200)).body[0]).toEqual({ profileId, ...zero })
      room.chessState!.winner = winner
      await persistMatch(prisma, structuredClone(room))
      await persistMatch(prisma, room)
      if (winner === 'w') expect((await read().expect(200)).body[0]).toMatchObject({ wins: 0, losses: 1, total: 1 })
    }
    const last = await prisma.matchRecord.findUniqueOrThrow({ where: { id: room.matchId } })
    await read().expect(200, [
      { profileId, wins: 1, draws: 1, losses: 1, total: 3, lastPlayedAt: last.endedAt!.toISOString() },
      { profileId: idleId, ...zero }
    ])
  } finally {
    await prisma.matchRecord.deleteMany({ where: { id: { in: matchIds } } })
    await prisma.platformConfig.deleteMany({ where: { key: `virtual.profileStats:${profileId}` } })
    if (saved) await prisma.platformConfig.update({ where, data: { value: saved.value!, updatedAt: saved.updatedAt } })
    else await prisma.platformConfig.deleteMany({ where })
    await prisma.account.delete({ where: { id: account.id } })
  }
})
