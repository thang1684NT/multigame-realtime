import { z } from 'zod'
import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { PaymentsService } from './payments.service.js'
import { payGateway } from './payos.client.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { createHash } from 'node:crypto'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'

export function registerPaymentsModule(context: HttpContext) {
  const { router, endpoint } = context, service = new PaymentsService(context.prisma)
  router.get('/payments/packages', endpoint(async () => service.packages(), false))
  router.post('/payments/topups', endpoint(async (req, _res, ctx) => service.createTopup(ctx.account.id, req.body), true, true))
  router.get('/payments/topups', endpoint(async (req, _res, ctx) => service.myTopups(ctx.account.id, req.query), true, true))
  router.get('/payments/topups/:id', endpoint(async (req, _res, ctx) => service.getTopup(ctx.account.id, z.string().uuid().parse(req.params.id)), true, true))
  router.post('/payments/topups/:id/cancel', endpoint(async (req, _res, ctx) => service.cancelTopup(ctx.account.id, z.string().uuid().parse(req.params.id)), true, true))
  // Local mock only: completes a mock checkout so the wallet demo works without PayOS keys.
  // Disabled whenever the real gateway is active (and in production by payGateway()).
  router.post('/payments/topups/:id/simulate', endpoint(async (req, _res, ctx) => {
    const gateway = payGateway()
    if (!gateway.mock) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn.')
    const id = z.string().uuid().parse(req.params.id)
    const order = await context.prisma.topupOrder.findFirst({ where: { id, accountId: ctx.account.id } })
    if (!order) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy đơn nạp.')
    const fingerprint = createHash('sha256').update(`mock-simulate:${order.id}`).digest('hex')
    const result = await service.settleTopup({
      orderCode: order.orderCode, amount: order.amountVnd, currency: 'VND',
      paymentLinkId: order.paymentLinkId ?? `mock-${order.orderCode.toString()}`, bankReference: `mock-${order.orderCode.toString()}`,
      providerStatus: 'PAID', source: 'PAYOS_MOCK_SIMULATE', fingerprint, verified: true, raw: { orderId: order.id }, success: true
    })
    return { ...result, order: await service.getTopup(ctx.account.id, id) }
  }, true, true))
  // Public webhook (no player session): PayOS signature is the credential. Body cap is the global 16kb JSON limit.
  router.post('/payments/payos/webhook', async (req, res) => {
    try {
      const result = await service.handleWebhook(req.body)
      res.status(200).json(result)
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? Number((error as { status: number }).status) : 500
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: status === 401 ? 'Chữ ký webhook không hợp lệ.' : 'Không xử lý được webhook.' })
    }
  })
  router.get('/admin/topups', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return service.adminOrders(req.query) }, true, true, true))
  router.post('/admin/topups/:id/reconcile', endpoint(async (req, _res, ctx) => service.adminReconcile(ctx.account, z.string().uuid().parse(req.params.id)), true, true, true))
  router.post('/admin/topup-packages', endpoint(async (req, _res, ctx) => service.savePackage(ctx.account, req.body), true, true, true))
  router.patch('/admin/topup-packages/:id', endpoint(async (req, _res, ctx) => service.savePackage(ctx.account, req.body, z.string().uuid().parse(req.params.id)), true, true, true))
}
export { PaymentsService } from './payments.service.js'
