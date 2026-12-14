import type { PrismaClient } from '@prisma/client'
import type { PlayerProgress } from '@multigame/contracts'
import { z } from 'zod'
import type { ServiceOperation } from '../../../shared/interfaces/application.interface.js'

const DAY = 86_400_000
const VN_OFFSET = 7 * 3_600_000
const WINDOW = 28
const dateKey = (millis: number) => new Date(millis + VN_OFFSET).toISOString().slice(0, 10)

export async function playerProgress(db: PrismaClient, accountId: string, now = new Date()): Promise<PlayerProgress> {
  const today = Math.floor((now.getTime() + VN_OFFSET) / DAY) * DAY - VN_OFFSET
  const start = today - (WINDOW - 1) * DAY
  // Generic ratings cover all completed games, including matches also rated in a chess pool.
  const [games, achievements, recent] = await Promise.all([
    db.rating.findMany({ where: { accountId }, orderBy: [{ played: 'desc' }, { game: 'asc' }],
      select: { game: true, played: true, wins: true, losses: true, draws: true } }),
    db.achievement.count({ where: { accountId } }),
    db.matchRecord.findMany({
      where: { memberships: { some: { accountId } }, status: 'FINISHED', endedAt: { gte: new Date(start), lte: now } },
      select: { endedAt: true }
    })
  ])
  const days = Array.from({ length: WINDOW }, (_, i) => ({ date: dateKey(start + i * DAY), played: 0 }))
  for (const { endedAt } of recent) {
    if (endedAt) days[Math.floor((endedAt.getTime() - start) / DAY)].played++
  }
  let streak = 0, best = 0
  for (const day of days) {
    streak = day.played ? streak + 1 : 0
    best = Math.max(best, streak)
  }
  // Today's streak remains alive until midnight, even before the first match.
  let current = 0
  for (let i = days.at(-1)?.played ? WINDOW - 1 : WINDOW - 2; i >= 0 && days[i].played; i--) current++
  const played = games.reduce((sum, row) => sum + row.played, 0)
  const wins = games.reduce((sum, row) => sum + row.wins, 0)
  const xp = played * 10 + wins * 5 + achievements * 25
  const level = 1 + Math.floor(xp / 100)
  const title = level >= 30 ? 'Huyền thoại' : level >= 15 ? 'Cao thủ' : level >= 5 ? 'Kỳ cựu' : 'Tân binh'
  return { xp, level, title, played, wins, games, days, current, best }
}

export function getProgress(db: PrismaClient): ServiceOperation {
  return async (req, _res, { account }) => {
    z.strictObject({}).parse(req.query)
    return playerProgress(db, account.id)
  }
}
