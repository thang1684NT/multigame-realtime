import { z } from 'zod'
import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { XuService } from './xu.service.js'
import { requireStepUp } from '../admin/services/admin-step-up.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'

export function registerXuModule(context: HttpContext) {
  const { router, endpoint } = context, service = new XuService(context.prisma)
  router.get('/xu/wallet', endpoint(async (_req, _res, ctx) => service.walletView(ctx.account.id), true))
  router.get('/xu/ledger', endpoint(async (req, _res, ctx) => service.ledger(ctx.account.id, req.query), true))
  router.post('/xu/exchange', endpoint(async (req, _res, ctx) => service.exchange(ctx.account, req.body), true, true))
  router.post('/xu/daily-claim', endpoint(async (_req, _res, ctx) => service.claimDaily(ctx.account), true, true))
  router.get('/admin/users/:id/xu', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.walletView(z.string().uuid().parse(req.params.id))
  }, true, true, true))
  router.post('/admin/users/:id/xu', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account); await requireStepUp(ctx)
    return service.adjustXu(ctx.account, z.string().uuid().parse(req.params.id), req.body)
  }, true, true, true))
}
