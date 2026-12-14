import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'

const server = createRealtimeServer(prisma)
const bots = ['stockfish-9001', 'pikafish-9002', 'abjchess-9003']
const engineWords = /stockfish|pikafish|ab-?jchess|engine|bot/i

beforeAll(async () => {
  for (const bot of [
    { id: bots[0], name: 'Stockfish 9001', engineElo: 2600 },
    { id: bots[1], name: 'Pikafish 9002', engineElo: 2400 },
    { id: bots[2], name: 'AB-JChess 9003', engineElo: 2200 }
  ]) await prisma.botProfile.upsert({ where: { id: bot.id }, create: bot, update: {} })
  await prisma.chessRating.upsert({
    where: { ownerKey_pool: { ownerKey: 'bot:' + bots[0], pool: 'RAPID' } },
    create: { ownerKey: 'bot:' + bots[0], botId: bots[0], pool: 'RAPID',
      rating: 2450, peakRating: 2450, placementPlayed: 10, played: 0 },
    update: {}
  })
  for (const [botId, rating] of [[bots[1], 2300], [bots[2], 2100]] as const)
    await prisma.xiangqiRating.upsert({
      where: { ownerKey_variant: { ownerKey: 'bot:' + botId, variant: 'HIDDEN' } },
      create: { ownerKey: 'bot:' + botId, botId, variant: 'HIDDEN', rating, peakRating: rating, placementPlayed: 10, played: 0 },
      update: {}
    })
})

afterAll(async () => {
  await prisma.botProfile.deleteMany({ where: { id: { in: bots } } })
  await prisma.$disconnect()
})

describe('Leaderboards present virtual opponents as regular players', () => {
  it('returns chess virtual opponents with neutral names and a plausible ranked history', async () => {
    const response = await request(server.app).get('/api/leaderboards?game=CHESS&pool=RAPID&kind=ALL').expect(200)
    const row = response.body.find((entry: { player: { id: string } }) => entry.player.id === bots[0])
    expect(row).toBeTruthy()
    expect(row.isBot).toBe(true)
    expect(row.player.displayName).not.toMatch(engineWords)
    expect(row.player.avatarUrl).toMatch(/multigame\/avatars\/defaults\//)
    expect(row.rankedPlayed).toBeGreaterThanOrEqual(30)
    expect(row.played).toBe(0)
  })

  it('returns xiangqi virtual opponents in the public board without engine branding', async () => {
    const response = await request(server.app).get('/api/leaderboards?game=XIANGQI&variant=HIDDEN').expect(200)
    const virtual = response.body.filter((entry: { player: { id: string } }) => bots.includes(entry.player.id))
    expect(virtual).toHaveLength(2)
    for (const row of virtual) {
      expect(row.player.displayName).not.toMatch(engineWords)
      expect(row.player.avatarUrl).toMatch(/multigame\/avatars\/defaults\//)
      expect(row.rankedPlayed).toBeGreaterThanOrEqual(10)
    }
  })

  it('keeps human-only filtering available without exposing bot wording in the default board', async () => {
    const response = await request(server.app).get('/api/leaderboards?game=CHESS&pool=RAPID').expect(200)
    expect(response.body.some((entry: { player: { id: string } }) => entry.player.id === bots[0])).toBe(false)
    const humanOnly = await request(server.app).get('/api/leaderboards?game=CHESS&pool=RAPID&kind=HUMAN').expect(200)
    expect(humanOnly.body.some((entry: { player: { id: string } }) => bots.includes(entry.player.id))).toBe(false)
  })
})
