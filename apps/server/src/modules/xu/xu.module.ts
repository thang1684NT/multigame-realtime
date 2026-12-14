import { z } from 'zod'
import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { dailyMissionParams, XuService } from './xu.service.js'
import { getXuConfig, updateXuConfig } from './xu-config.service.js'
import { botAdminActivity, botFinanceHistory, botFinanceSummary, updateBotFinanceLimits } from './bot-finance.service.js'
import { requireStepUp } from '../admin/services/admin-step-up.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'

const emptyInput = z.strictObject({})

export function registerXuModule(context: HttpContext) {
  const { router, endpoint } = context, service = new XuService(context.prisma)
  router.get('/xu/wallet', endpoint(async (_req, _res, ctx) => service.walletView(ctx.account.id), true))
  router.get('/xu/ledger', endpoint(async (req, _res, ctx) => service.ledger(ctx.account.id, req.query), true))
  router.post('/xu/exchange', endpoint(async (req, _res, ctx) => service.exchange(ctx.account, req.body), true, true))
  router.post('/xu/daily-claim', endpoint(async (_req, _res, ctx) => service.claimDaily(ctx.account), true, true))
  router.get('/xu/missions', endpoint(async (req, _res, ctx) => {
    emptyInput.parse(req.query)
    emptyInput.optional().parse(req.body)
    return service.missions(ctx.account)
  }, true, true))
  router.post('/xu/missions/:id/claim', endpoint(async (req, _res, ctx) => {
    const { id } = dailyMissionParams.parse(req.params)
    emptyInput.parse(req.query)
    emptyInput.parse(req.body)
    return service.claimMission(ctx.account, id)
  }, true, true))
  router.get('/admin/users/:id/xu', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.walletView(z.string().uuid().parse(req.params.id))
  }, true, true, true))
  router.post('/admin/users/:id/xu', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account); await requireStepUp(ctx)
    return service.adjustXu(ctx.account, z.string().uuid().parse(req.params.id), req.body)
  }, true, true, true))
  router.get('/admin/users/:id/xu/stats', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.userStats(z.string().uuid().parse(req.params.id))
  }, true, true, true))
  router.get('/admin/xu/finance', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    const days = Number(typeof req.query.days === 'string' ? req.query.days : 14)
    return service.financeSummary(Number.isFinite(days) ? days : 14)
  }, true, true, true))
  router.get('/admin/xu/bot-finance', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    emptyInput.parse(req.query)
    emptyInput.optional().parse(req.body)
    return botFinanceSummary(context.prisma)
  }, true, true, true))
  router.get('/admin/xu/bot-finance/history', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    emptyInput.optional().parse(req.body)
    return botFinanceHistory(context.prisma, req.query)
  }, true, true, true))
  router.get('/admin/xu/bot-finance/activity', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    emptyInput.optional().parse(req.body)
    return botAdminActivity(context.prisma, req.query)
  }, true, true, true))
  router.put('/admin/xu/bot-finance/limits', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    await requireStepUp(ctx)
    emptyInput.parse(req.query)
    return updateBotFinanceLimits(context.prisma, ctx.account, req.body)
  }, true, true, true))
  router.get('/admin/xu/stakes', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.stakesList(req.query)
  }, true, true, true))
  router.get('/admin/xu/stakes/:id', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.stakeDetail(z.string().uuid().parse(req.params.id))
  }, true, true, true))
  router.post('/admin/xu/stakes/:id/refund', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account); await requireStepUp(ctx)
    return service.refundStuckStake(ctx.account, z.string().uuid().parse(req.params.id), req.body)
  }, true, true, true))
  router.get('/admin/xu/system-ledger', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    return service.systemLedger(req.query)
  }, true, true, true))
  router.get('/admin/xu/system-ledger/export', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    const from = typeof req.query.from === 'string' ? req.query.from : undefined
    const to = typeof req.query.to === 'string' ? req.query.to : undefined
    if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to))))
      throw new Error('Khoảng ngày xuất dữ liệu không hợp lệ.')
    return service.exportSystemLedgerCsv(from, to)
  }, true, true, true))
  router.get('/admin/xu/farm-pairs', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    const limit = Number(typeof req.query.limit === 'string' ? req.query.limit : 20)
    return { pairs: await service.farmPairs(Number.isFinite(limit) ? limit : 20) }
  }, true, true, true))
  router.post('/admin/xu/house-grant', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account); await requireStepUp(ctx)
    return service.houseGrant(ctx.account, req.body)
  }, true, true, true))
  router.get('/admin/xu/config', endpoint(async (_req, _res, ctx) => {
    requireAdmin(ctx.account)
    return getXuConfig(context.prisma)
  }, true, true, true))
  router.put('/admin/xu/config', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account); await requireStepUp(ctx)
    return updateXuConfig(context.prisma, ctx.account, req.body)
  }, true, true, true))
}
