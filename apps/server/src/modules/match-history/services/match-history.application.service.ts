import { z } from 'zod'
import { unoActionSchema } from '@multigame/contracts/schemas'
import { createUnoDeck } from '../../../game-engines/uno/uno.engine.js'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { MatchHistoryHttpRepository } from '../repositories/match-history.http.repository.js'

// Older records stored the engine snapshot. Only expose results and moves visible at the table.
const unoSummary = z.object({
  status: z.literal('FINISHED').optional(),
  winnerSocketId: z.string().nullable(),
  awardPoints: z.number().int().nonnegative(),
  placements: z.array(z.object({ socketId: z.string(), place: z.number().int(), handPoints: z.number().int() })).nullable(),
  departedSocketIds: z.array(z.string()).default([])
})
const unoMove = z.object({ type: z.literal('uno:action'), actor: z.string(), at: z.number(), payload: unoActionSchema })
const unoFaces = new Map(createUnoDeck().map(card => [card.id, card]))

function unoReplay(finalState: unknown, actions: unknown) {
  const summary = unoSummary.safeParse(finalState)
  return {
    finalState: summary.success ? summary.data : null,
    actions: Array.isArray(actions) ? actions.flatMap(action => {
      const move = unoMove.safeParse(action)
      if (!move.success) return []
      const { payload } = move.data
      const card = payload.type === 'play' ? unoFaces.get(payload.cardId) : undefined
      return [{ ...move.data, payload: { ...payload, card } }]
    }) : []
  }
}

export function createMatchHistoryService(
  context: ApplicationContext,
  repository: MatchHistoryHttpRepository
) {
  return {
    getMatches: (async (req, _res, ctx) => {
      const query = z
        .strictObject({
          game: z.enum(['CARO', 'CHESS', 'XIANGQI', 'PICTIONARY', 'UNO', 'MEONO']).optional(),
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
      if (match.game === 'UNO') return { ...match, ...unoReplay(match.finalState, match.actions) }
      if (match.game === 'MEONO') {
        const final = z.object({ status: z.literal('FINISHED'), winnerSocketId: z.string() }).safeParse(match.finalState)
        const actions = z.array(z.object({ type: z.literal('meono:public'), actor: z.literal('table'), payload: z.object({ text: z.string() }) })).safeParse(match.actions)
        return { ...match, finalState: final.success ? final.data : null, actions: actions.success ? actions.data : [] }
      }
      return match
    }) satisfies ServiceOperation
  }
}
