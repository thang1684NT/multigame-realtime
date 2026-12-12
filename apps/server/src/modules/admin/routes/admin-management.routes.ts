import { z } from 'zod'
import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import { AdminManagementService } from '../services/admin-management.service.js'
import { AdminWalletService } from '../services/admin-wallet.service.js'
import { AdminOperationsService } from '../services/admin-operations.service.js'
import { requireAdmin } from '../../cosmetics/cosmetics.service.js'
import { readToken } from '../../auth/services/auth.service.js'
import { consumeAdminWrite } from '../../../infrastructure/cache/admin-write-limiter.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { exportKind, streamExport } from '../services/admin-export.js'
export function registerAdminManagement(context: HttpContext) {
  const s = new AdminManagementService(context.prisma, context.store), { router, endpoint } = context
  const id = (value: unknown) => z.string().uuid().parse(value)
  const wallet = new AdminWalletService(context.prisma), ops = new AdminOperationsService(context.prisma, context.store)
  router.get('/admin/wallets/summary', endpoint(async (_req, _res, ctx) => { requireAdmin(ctx.account); return wallet.summary() }, true, true, true))
  router.get('/admin/wallets/transactions', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return wallet.ledger(req.query) }, true, true, true))
  router.post('/admin/users/:id/gifts/preview', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return wallet.preview(id(req.params.id), req.body) }, true, true, true))
  router.post('/admin/users/:id/gifts', endpoint(async (req, _res, ctx) => wallet.gift(ctx.account, id(req.params.id), req.body), true, true, true))
  router.get('/admin/rooms', endpoint(async req => ops.rooms(req.query), true, true, true))
  const roomCode = (value: unknown) => z.string().regex(/^[A-Z2-9]{6}$/).parse(value)
  router.get('/admin/rooms/:code', endpoint(async req => ops.rooms({}, roomCode(req.params.code)), true, true, true))
  router.post('/admin/rooms/:code/kick', endpoint(async (req, _res, ctx) => ops.roomCommand(ctx.account, roomCode(req.params.code), 'kick', req.body), true, true, true))
  router.post('/admin/rooms/:code/close', endpoint(async (req, _res, ctx) => ops.roomCommand(ctx.account, roomCode(req.params.code), 'close', req.body), true, true, true))
  router.get('/admin/matches', endpoint(async req => ops.matches(req.query), true, true, true))
  router.get('/admin/matches/:id', endpoint(async req => ops.match(z.string().min(1).max(100).parse(req.params.id)), true, true, true))
  router.get('/admin/reports', endpoint(async req => ops.reports(req.query), true, true, true))
  router.patch('/admin/reports/:id', endpoint(async (req, _res, ctx) => ops.review(ctx.account, id(req.params.id), req.body), true, true, true))
  router.post('/admin/messages/:id/hide', endpoint(async (req, _res, ctx) => ops.hideMessage(ctx.account, id(req.params.id), req.body), true, true, true))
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
  router.post('/admin/users/:id/password', endpoint(async (req, _res, ctx) => s.resetPassword(ctx.account, id(req.params.id), req.body), true, true, true))
  router.post('/admin/users-bulk', endpoint(async (req, _res, ctx) => s.bulk(ctx.account, req.body), true, true, true))
  // CSV streams cannot go through `endpoint` (JSON responses), so the same checks are applied here:
  // session, registered, ADMIN only, and the admin write budget (exports are sensitive bulk reads).
  router.get('/admin/export/:kind', async (req, res, next) => {
    try {
      const session = await context.accounts.session(readToken(req.headers))
      if (!session) return void res.status(401).json({ error: 'Phiên đã hết hạn. Vui lòng vào lại.' })
      if (session.account.isGuest || session.account.role !== 'ADMIN')
        return void res.status(403).json({ error: 'Chỉ quản trị viên được xuất dữ liệu.' })
      const kind = exportKind.safeParse(req.params.kind)
      if (!kind.success) return void res.status(404).json({ error: 'Không có loại dữ liệu này.' })
      if (!(await consumeAdminWrite(session.account.id)))
        return void res.status(429).json({ error: 'Bạn thao tác quản trị quá nhanh. Vui lòng chờ một phút rồi thử lại.' })
      await streamExport(context.prisma, session.account, kind.data, req.query as Record<string, unknown>, res)
    } catch (error) {
      if (res.headersSent) return void res.end()
      if (error instanceof z.ZodError) return void res.status(400).json({ error: error.issues[0]?.message ?? 'Bộ lọc không hợp lệ.' })
      if (error instanceof PublicError) return void res.status(error.status).json({ error: error.message, code: error.code })
      next(error)
    }
  })
  router.patch('/admin/users/:id', endpoint(async (req, _res, ctx) => s.mutate(ctx.account, id(req.params.id), 'profile', req.body), true, true, true))
  router.post('/admin/users/:id/revoke-sessions', endpoint(async (req, _res, ctx) => s.mutate(ctx.account, id(req.params.id), 'revoke', req.body), true, true, true))
}
