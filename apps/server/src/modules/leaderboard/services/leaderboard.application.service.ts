import { Game } from '@prisma/client'
import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import { defaultAvatarForSeed, defaultAvatarPath } from '../../media/default-avatars.js'
import { virtualPlayerName, virtualRankedPlayed } from '../../../infrastructure/bots/virtual-players.js'
import type { LeaderboardHttpRepository } from '../repositories/leaderboard.http.repository.js'

const publicBot = (bot: { id: string }) => ({
  id: bot.id,
  displayName: virtualPlayerName(bot.id),
  username: null,
  avatarUrl: defaultAvatarPath(defaultAvatarForSeed(bot.id))
})

export function createLeaderboardService(
  context: ApplicationContext,
  repository: LeaderboardHttpRepository
) {
  return {
    getLeaderboards: (async (req) => {
      const game = z.enum(Game).parse(req.query.game ?? 'CARO')
      if (game === 'XIANGQI') {
        const input = z.strictObject({ game: z.literal('XIANGQI'), variant: z.enum(['OPEN', 'HIDDEN']).default('OPEN'),
          kind: z.enum(['ALL', 'HUMAN']).default('ALL') }).parse(req.query)
        const rows = await repository.xiangqiRating_findMany({
          where: {
            variant: input.variant, placementPlayed: { gte: 10 },
            OR: [
              { accountId: { not: null }, account: { isGuest: false } },
              ...(input.kind === 'ALL' ? [{ botId: { not: null }, bot: { enabled: true } }] : [])
            ]
          },
          select: { id: true, variant: true, rating: true, peakRating: true, placementPlayed: true, played: true,
            account: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
            bot: { select: { id: true } } },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }], take: 50
        })
        return rows.flatMap(({ account, bot, ...row }) => {
          const player = account ?? (bot ? publicBot(bot) : null)
          if (!player) return []
          return [{
            ...row,
            rankedPlayed: bot ? Math.max(row.played, virtualRankedPlayed(bot.id, row.rating)) : row.played,
            isBot: Boolean(bot),
            player
          }]
        })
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
            bot: { select: { id: true } } },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }], take: seasonal ? 100 : 50
        })
        return rows.map(row => {
          const rating = seasonMap.get(row.ownerKey)?.rating ?? row.rating
          const seasonPlayed = seasonMap.get(row.ownerKey)?.played
          return { id: row.id, rating,
            played: seasonPlayed ?? row.played,
            rankedPlayed: seasonPlayed ?? (row.bot
              ? Math.max(row.played, virtualRankedPlayed(row.bot.id, rating))
              : row.played),
            placementPlayed: row.placementPlayed,
            pool: row.pool, isBot: Boolean(row.bot), player: row.account ?? (row.bot ? publicBot(row.bot) : null) }
        }).filter(row => row.player).sort((a, b) => b.rating - a.rating).slice(0, 50)
      }
      const { seasonId } = z.strictObject({ game: z.enum(Game).optional(), seasonId: uuid.optional() }).parse(req.query)
      const rows = seasonId
        ? await repository.seasonRating_findMany({
            where: { game, seasonId, played: { gte: 3 } },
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
        select: { id: true, displayName: true, username: true, avatarUrl: true }
      })
      const players = new Map(users.map(user => [user.id, user]))
      return rows.flatMap(row => {
        const player = players.get(row.accountId)
        return player ? [{ ...row, player }] : []
      })
    }) satisfies ServiceOperation,
    getSeasons: (async () =>
      repository.season_findMany({
        orderBy: { startsAt: 'desc' },
        take: 20
      })) satisfies ServiceOperation
  }
}
