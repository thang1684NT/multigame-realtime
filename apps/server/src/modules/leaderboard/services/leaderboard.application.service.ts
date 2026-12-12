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
      if (game === 'XIANGQI') {
        const input = z.strictObject({ game: z.literal('XIANGQI'), variant: z.enum(['OPEN', 'HIDDEN']).default('OPEN') }).parse(req.query)
        const rows = await repository.xiangqiRating_findMany({
          where: { variant: input.variant, placementPlayed: { gte: 10 }, accountId: { not: null }, account: { isGuest: false } },
          select: { id: true, variant: true, rating: true, peakRating: true, placementPlayed: true, played: true,
            account: { select: { id: true, displayName: true, username: true, avatarUrl: true } } },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }], take: 50
        })
        return rows.map(({ account, ...row }) => ({ ...row, player: account, isBot: false }))
      }
      if (game === 'CHESS' && req.query.pool !== undefined) {
        const input = z.strictObject({
          game: z.literal('CHESS'), pool: z.enum(['BLITZ', 'RAPID', 'LONG']),
          seasonId: uuid.optional(), kind: z.enum(['HUMAN', 'BOT', 'ALL']).default('HUMAN')
        }).parse(req.query)
        const seasonal = input.seasonId ? await repository.chessSeasonRating_findMany({
          where: { seasonId: input.seasonId, pool: input.pool, played: { gt: 0 },
            ...(input.kind === 'HUMAN' ? { ownerKey: { startsWith: 'user:' } } : input.kind === 'BOT' ? { ownerKey: { startsWith: 'bot:' } } : {}) },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }], take: 100
        }) : null
        const seasonMap = new Map(seasonal?.map(row => [row.ownerKey, row]))
        const rows = await repository.chessRating_findMany({
          where: { pool: input.pool, placementPlayed: { gte: 10 },
            ...(input.kind === 'HUMAN' ? { accountId: { not: null }, account: { isGuest: false } } :
              input.kind === 'BOT' ? { botId: { not: null }, bot: { enabled: true } } :
              { OR: [{ account: { isGuest: false } }, { bot: { enabled: true } }] }),
            ...(seasonal ? { ownerKey: { in: seasonal.map(row => row.ownerKey) } } : {})
          },
          include: { account: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
            bot: { select: { id: true, name: true } } },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }], take: seasonal ? 100 : 50
        })
        return rows.map(row => ({ id: row.id, rating: seasonMap.get(row.ownerKey)?.rating ?? row.rating,
          played: seasonMap.get(row.ownerKey)?.played ?? row.played, placementPlayed: row.placementPlayed,
          pool: row.pool, isBot: Boolean(row.bot), player: row.account ?? (row.bot ? {
            id: row.bot.id, displayName: row.bot.name, username: null
          } : null) })).filter(row => row.player).sort((a, b) => b.rating - a.rating).slice(0, 50)
      }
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
