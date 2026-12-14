import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { MatchHistoryHttpRepository } from '../repositories/match-history.http.repository.js'
export function createMatchHistoryService(
  context: ApplicationContext,
  repository: MatchHistoryHttpRepository
) {
  return {
    getMatches: (async (req, _res, ctx) => {
      const query = z
        .strictObject({
          game: z.enum(['CARO', 'CHESS', 'XIANGQI', 'PICTIONARY', 'UNO']).optional(),
          mode: z.enum(['CASUAL', 'RANKED']).optional(),
          before: uuid.optional(),
          limit: z.coerce.number().int().min(1).max(50).default(20),
          page: z.literal('1').optional()
        })
        .parse(req.query)
      const page = await context.history(
        ctx.account.id,
        query.before,
        query.page ? query.limit : 50,
        { game: query.game, mode: query.mode }
      )
      return query.page ? page : page.items
    }) satisfies ServiceOperation,
    getMatchesId: (async (req, res, ctx) => {
      const match = await repository.matchRecord_findUnique({
        where: { id: uuid.parse(req.params.id) }
      })
      if (
        !match ||
        !match.endedAt ||
        (!(await repository.matchParticipant_findUnique({
          where: { matchId_accountId: { matchId: match.id, accountId: ctx.account.id } }
        })) &&
          (match.config as { visibility?: string }).visibility !== 'PUBLIC')
      ) {
        res.status(404)
        return { error: 'Không tìm thấy trận.' }
      }
      return match
    }) satisfies ServiceOperation
  }
}
