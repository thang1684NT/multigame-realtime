import type { Prisma, PrismaClient } from '@prisma/client'
import type { ChessPool } from '@multigame/contracts/chess'
import type { ActiveRoom } from '../../rooms/services/room.service.js'

export const placementGames = 10
export const humanKey = (accountId: string) => 'user:' + accountId
export const botKey = (botId: string) => 'bot:' + botId

export function eloChange(rating: number, opponent: number, score: number, placements: number) {
  const k = placements < placementGames ? 64 : 32
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400))
  return { k, expected, after: Math.max(0, rating + Math.round(k * (score - expected))) }
}

export async function ensureChessRating(prisma: PrismaClient, accountId: string, pool: ChessPool) {
  return prisma.chessRating.upsert({
    where: { ownerKey_pool: { ownerKey: humanKey(accountId), pool } },
    create: { ownerKey: humanKey(accountId), accountId, pool },
    update: {}
  })
}

export async function recordChessRatings(
  tx: Prisma.TransactionClient,
  room: ActiveRoom,
  result: { winners: string[]; draw: boolean }
) {
  const pool = room.settings?.chessPool
  if (!pool || room.game !== 'CHESS' || room.settings?.mode !== 'RANKED') return
  if (room.players.length !== 2) return
  const identities = room.players.map(player => {
    if (player.isBot && room.matchmakingManaged && player.botProfileId)
      return { ownerKey: botKey(player.botProfileId), botId: player.botProfileId }
    if (!player.isBot && player.registered && player.accountId)
      return { ownerKey: humanKey(player.accountId), accountId: player.accountId }
    throw new Error('Đối thủ xếp hạng không hợp lệ.')
  })
  if (identities[0].ownerKey === identities[1].ownerKey) throw new Error('Trùng đối thủ xếp hạng.')
  const rows = await Promise.all(identities.map(identity => tx.chessRating.upsert({
    where: { ownerKey_pool: { ownerKey: identity.ownerKey, pool } },
    create: { ...identity, pool }, update: {}
  })))
  const season = await tx.season.findFirst({
    where: { startsAt: { lte: new Date() }, endsAt: { gt: new Date() } }
  })
  const results = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], player = room.players[i]
    const score = result.draw ? 0.5 : result.winners.includes(player.socketId) ? 1 : 0
    const change = eloChange(row.rating, rows[1 - i].rating, score, row.placementPlayed)
    const placementPlayed = Math.min(placementGames, row.placementPlayed + 1)
    await tx.chessRating.update({ where: { id: row.id }, data: {
      rating: change.after, peakRating: Math.max(row.peakRating, change.after), placementPlayed,
      played: { increment: 1 }, wins: { increment: score === 1 ? 1 : 0 },
      losses: { increment: score === 0 ? 1 : 0 }, draws: { increment: score === 0.5 ? 1 : 0 }
    } })
    await tx.chessRatingChange.create({ data: {
      matchId: room.matchId!, ownerKey: row.ownerKey, pool,
      before: row.rating, after: change.after, k: change.k, expected: change.expected
    } })
    if (season) {
      const seasonRow = await tx.chessSeasonRating.upsert({
        where: { seasonId_ownerKey_pool: { seasonId: season.id, ownerKey: row.ownerKey, pool } },
        create: { seasonId: season.id, ownerKey: row.ownerKey, pool, rating: row.rating }, update: {}
      })
      await tx.chessSeasonRating.update({ where: { id: seasonRow.id }, data: {
        rating: { increment: change.after - row.rating }, played: { increment: 1 }
      } })
    }
    results.push({ socketId: player.socketId, before: row.rating, after: change.after, placementPlayed })
  }
  return results
}
