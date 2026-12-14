import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { ActiveRoom } from './room.service.js'
import { CONFIG_KEY, configSchema } from './virtual-config.js'

const statsKey = (id: string) => `virtual.profileStats:${id}`
const count = z.number().int().nonnegative()
const statsSchema = z.strictObject({ wins: count, draws: count, losses: count, lastPlayedAt: z.iso.datetime().nullable() })
const emptyStats = { wins: 0, draws: 0, losses: 0, lastPlayedAt: null }

export async function recordVirtualProfileResult(
  tx: Prisma.TransactionClient, room: ActiveRoom, result: { winners: string[]; draw: boolean }, endedAt: Date
) {
  if (!room.virtualRoom || !room.virtualProfileId || room.matchmakingManaged || room.settings?.mode === 'RANKED') return
  const host = room.players.find(player => player.socketId === room.hostSocketId)
  if (!host?.isBot) return

  const key = statsKey(room.virtualProfileId)
  // A non-empty upsert locks this profile until the match transaction commits,
  // so overlapping finishes cannot overwrite each other's counters.
  const row = await tx.platformConfig.upsert({
    where: { key }, create: { key, value: emptyStats }, update: { updatedAt: endedAt }
  })
  const stats = statsSchema.parse(row.value)
  const field = result.draw ? 'draws' : result.winners.includes(host.socketId) ? 'wins' : 'losses'
  stats[field]++
  const playedAt = endedAt.toISOString()
  if (!stats.lastPlayedAt || playedAt > stats.lastPlayedAt) stats.lastPlayedAt = playedAt
  await tx.platformConfig.update({ where: { key }, data: { value: stats } })
}

export async function getVirtualProfileStats(db: PrismaClient) {
  const saved = await db.platformConfig.findUnique({ where: { key: CONFIG_KEY } })
  if (!saved) return []
  const { profiles } = configSchema.parse(saved.value)
  const rows = await db.platformConfig.findMany({ where: { key: { in: profiles.map(profile => statsKey(profile.id)) } } })
  const byKey = new Map(rows.map(row => [row.key, statsSchema.parse(row.value)]))
  return profiles.map(({ id }) => {
    const stats = byKey.get(statsKey(id)) ?? emptyStats
    return { profileId: id, ...stats, total: stats.wins + stats.draws + stats.losses }
  })
}
