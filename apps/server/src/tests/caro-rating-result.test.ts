import { afterAll, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'

afterAll(() => prisma.$disconnect())
it('publishes and restores the actual Caro Elo deltas without committing the same result twice', async () => {
  const accounts = await Promise.all(['An', 'Bình'].map(displayName => prisma.account.create({ data: { displayName, isGuest: false } })))
  const store = new LobbyStore()
  // Only matchmaking constructs Ranked rooms internally; user room commands reject this mode.
  const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Rated Caro', game: 'CARO', visibility: 'PRIVATE', settings: { mode: 'RANKED' } })
  store.joinRoom({ socketId: 'b', nickname: 'Bình', code: room.code })
  room.players.forEach((player, index) => { player.accountId = accounts[index].id; player.registered = true; player.ready = true })
  expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
  room.caroState!.winner = 'X'
  const snapshot = structuredClone(room)
  await persistMatch(prisma, snapshot)
  await persistMatch(prisma, room)
  await persistMatch(prisma, room)
  expect(room.ratingResults).toEqual([
    expect.objectContaining({ socketId: 'a', before: 1000, after: 1016 }),
    expect.objectContaining({ socketId: 'b', before: 1000, after: 984 })
  ])
  expect(await prisma.ratingChange.count({ where: { matchId: room.matchId } })).toBe(2)
  const ratings = await prisma.rating.findMany({ where: { accountId: { in: accounts.map(account => account.id) }, game: 'CARO' } })
  expect(ratings.every(rating => rating.rankedPlayed === 1)).toBe(true)
})
