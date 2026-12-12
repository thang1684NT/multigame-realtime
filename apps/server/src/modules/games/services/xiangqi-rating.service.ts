import type { Prisma, PrismaClient } from '@prisma/client'
import type { XiangqiVariant } from '@multigame/contracts/xiangqi'
import type { ActiveRoom } from '../../rooms/services/room.service.js'
import { botKey, humanKey, eloChange } from './chess-rating.service.js'

export function ensureXiangqiRating(prisma: PrismaClient, accountId: string, variant: XiangqiVariant) {
  return prisma.xiangqiRating.upsert({ where: { ownerKey_variant: { ownerKey: humanKey(accountId), variant } },
    create: { ownerKey: humanKey(accountId), accountId, variant }, update: {} })
}

export async function restoreXiangqiRatings(tx: Prisma.TransactionClient, room: ActiveRoom) {
  const changes = await tx.xiangqiRatingChange.findMany({ where: { matchId: room.matchId } })
  const rows = await tx.xiangqiRating.findMany({ where: { variant: room.settings?.xiangqiVariant ?? 'OPEN', ownerKey: { in: changes.map(change => change.ownerKey) } } })
  return room.players.flatMap(player => {
    const key = player.isBot && player.botProfileId ? botKey(player.botProfileId) : player.accountId ? humanKey(player.accountId) : undefined
    const change = changes.find(change => change.ownerKey === key), row = rows.find(row => row.ownerKey === key)
    return change && row ? [{ socketId: player.socketId, before: change.before, after: change.after, placementPlayed: row.placementPlayed }] : []
  })
}

export async function recordXiangqiRatings(tx: Prisma.TransactionClient, room: ActiveRoom, result: { winners: string[]; draw: boolean }) {
  if (room.game !== 'XIANGQI' || room.settings?.mode !== 'RANKED' || room.players.length !== 2) return
  const variant = room.settings.xiangqiVariant ?? 'OPEN'
  const identities = room.players.map(player => {
    if (player.isBot && room.matchmakingManaged && player.botProfileId) return { ownerKey: botKey(player.botProfileId), botId: player.botProfileId }
    if (!player.isBot && player.registered && player.accountId) return { ownerKey: humanKey(player.accountId), accountId: player.accountId }
    throw new Error('Đối thủ xếp hạng không hợp lệ.')
  })
  if (identities[0].ownerKey === identities[1].ownerKey) throw new Error('Trùng đối thủ xếp hạng.')
  const rows = await Promise.all(identities.map(identity => tx.xiangqiRating.upsert({
    where: { ownerKey_variant: { ownerKey: identity.ownerKey, variant } }, create: { ...identity, variant }, update: {}
  })))
  const results = []
  for (let i = 0; i < 2; i++) {
    const row = rows[i], score = result.draw ? 0.5 : result.winners.includes(room.players[i].socketId) ? 1 : 0
    const change = eloChange(row.rating, rows[1 - i].rating, score, row.placementPlayed)
    const placementPlayed = Math.min(10, row.placementPlayed + 1)
    await tx.xiangqiRating.update({ where: { id: row.id }, data: {
      rating: change.after, peakRating: Math.max(row.peakRating, change.after), placementPlayed,
      played: { increment: 1 }, wins: { increment: score === 1 ? 1 : 0 }, losses: { increment: score === 0 ? 1 : 0 }, draws: { increment: score === 0.5 ? 1 : 0 }
    } })
    await tx.xiangqiRatingChange.create({ data: { matchId: room.matchId!, ownerKey: row.ownerKey, variant, before: row.rating, after: change.after, k: change.k, expected: change.expected } })
    results.push({ socketId: room.players[i].socketId, before: row.rating, after: change.after, placementPlayed })
  }
  return results
}
