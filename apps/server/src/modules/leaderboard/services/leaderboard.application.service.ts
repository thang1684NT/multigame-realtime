import { Game } from '@prisma/client'
import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { LeaderboardHttpRepository } from '../repositories/leaderboard.http.repository.js'
export function createLeaderboardService(
  context: ApplicationContext,
  repository: LeaderboardHttpRepository
) {
  return {
    getLeaderboards: (async (req) => {
      const game = z.enum(Game).parse(req.query.game ?? 'CARO')
      const rows = req.query.seasonId
        ? await repository.seasonRating_findMany({
            where: { game, seasonId: uuid.parse(req.query.seasonId), played: { gte: 3 } },
            orderBy: { rating: 'desc' },
            take: 50
          })
        : await repository.rating_findMany({
            where: { game, rankedPlayed: { gte: 3 }, account: { isGuest: false } },
            orderBy: { rating: 'desc' },
            take: 50
          })
      const users = await repository.account_findMany({
        where: { id: { in: rows.map((row) => row.accountId) }, isGuest: false },
        select: { id: true, displayName: true, username: true }
      })
      return rows
        .filter((row) => users.some((user) => user.id === row.accountId))
        .map((row) => ({ ...row, player: users.find((user) => user.id === row.accountId) }))
    }) satisfies ServiceOperation,
    getSeasons: (async () =>
      repository.season_findMany({
        orderBy: { startsAt: 'desc' },
        take: 20
      })) satisfies ServiceOperation
  }
}
