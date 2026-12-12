import { z } from 'zod'
import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import { AdminManagementService } from '../services/admin-management.service.js'
import { AdminWalletService } from '../services/admin-wallet.service.js'
import { AdminOperationsService } from '../services/admin-operations.service.js'
import { requireAdmin } from '../../cosmetics/cosmetics.service.js'
export function registerAdminManagement(context: HttpContext) {
  const s = new AdminManagementService(context.prisma, context.store), { router, endpoint } = context
  const id = (value: unknown) => z.string().uuid().parse(value)
  const wallet = new AdminWalletService(context.prisma), ops = new AdminOperationsService(context.prisma, context.store)
  router.get('/admin/wallets/summary', endpoint(async (_req, _res, ctx) => { requireAdmin(ctx.account); return wallet.summary() }, true, true, true))
  router.get('/admin/wallets/transactions', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return wallet.ledger(req.query) }, true, true, true))
  router.post('/admin/users/:id/gifts/preview', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return wallet.preview(id(req.params.id), req.body) }, true, true, true))
  router.post('/admin/users/:id/gifts', endpoint(async (req, _res, ctx) => wallet.gift(ctx.account, id(req.params.id), req.body), true, true, true))
  router.get('/admin/rooms', endpoint(async req => ops.rooms(req.query), true, true, true))
  router.get('/admin/rooms/:code', endpoint(async req => ops.rooms({}, z.string().regex(/^[A-Z2-9]{6}$/).parse(req.params.code)), true, true, true))
  router.get('/admin/matches', endpoint(async req => ops.matches(req.query), true, true, true))
  router.get('/admin/matches/:id', endpoint(async req => ops.match(z.string().min(1).max(100).parse(req.params.id)), true, true, true))
  router.get('/admin/reports', endpoint(async req => ops.reports(req.query), true, true, true))
  router.patch('/admin/reports/:id', endpoint(async (req, _res, ctx) => ops.review(ctx.account, id(req.params.id), req.body), true, true, true))
  router.get('/admin/seasons', endpoint(async (_req, _res, ctx) => { requireAdmin(ctx.account); return ops.seasons() }, true, true, true))
  router.post('/admin/seasons', endpoint(async (req, _res, ctx) => ops.saveSeason(ctx.account, req.body), true, true, true))
  router.patch('/admin/seasons/:id', endpoint(async (req, _res, ctx) => ops.saveSeason(ctx.account, req.body, id(req.params.id)), true, true, true))
  router.get('/admin/config', endpoint(async (_req, _res, ctx) => { requireAdmin(ctx.account); return ops.config() }, true, true, true))
  router.get('/admin/stats', endpoint(async (req, _res, ctx) => s.stats(ctx.account, req.query), true, true, true))
  router.get('/admin/users', endpoint(async (req, _res, ctx) => s.users(ctx.account, req.query), true, true, true))
  router.post('/admin/users', endpoint(async (req, _res, ctx) => s.create(ctx.account, req.body), true, true, true))
  router.get('/admin/users/:id', endpoint(async (req, _res, ctx) => s.detail(ctx.account, id(req.params.id)), true, true, true))
  for (const type of ['profile', 'role', 'ban', 'revoke'] as const) {
    router[type === 'profile' || type === 'role' ? 'patch' : 'post']('/admin/users/:id/' + type, endpoint(async (req, _res, ctx) => s.mutate(ctx.account, id(req.params.id), type, req.body), true, true, true))
  }
  router.get('/admin/audit', endpoint(async (req, _res, ctx) => s.audit(req.query, ctx.account), true, true, true))
  router.patch('/admin/users/:id', endpoint(async (req, _res, ctx) => s.mutate(ctx.account, id(req.params.id), 'profile', req.body), true, true, true))
  router.post('/admin/users/:id/revoke-sessions', endpoint(async (req, _res, ctx) => s.mutate(ctx.account, id(req.params.id), 'revoke', req.body), true, true, true))
}
