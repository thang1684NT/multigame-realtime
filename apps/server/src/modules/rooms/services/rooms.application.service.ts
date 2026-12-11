import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
export function createRoomsService(context: ApplicationContext) {
  const { store, parties, invites } = context
  return {
    getRoomInvites: (async (_req, res, ctx) => {
      if (!store) {
        res.status(503)
        return { error: 'Dịch vụ phòng chưa sẵn sàng.' }
      }
      return invites!.list(ctx.account.id)
    }) satisfies ServiceOperation,
    getPartiesMine: (async (_req, _res, ctx) =>
      parties.mine(ctx.account.id)) satisfies ServiceOperation,
    postParties: (async (_req, _res, ctx) =>
      parties.create(ctx.account.id)) satisfies ServiceOperation,
    postPartiesCodeJoin: (async (req, _res, ctx) =>
      parties.join(
        ctx.account.id,
        z
          .string()
          .regex(/^[0-9A-F]{8}$/)
          .parse(req.params.code)
      )) satisfies ServiceOperation,
    deletePartiesCode: (async (req, _res, ctx) =>
      parties.leave(
        ctx.account.id,
        z
          .string()
          .regex(/^[0-9A-F]{8}$/)
          .parse(req.params.code)
      )) satisfies ServiceOperation
  }
}
