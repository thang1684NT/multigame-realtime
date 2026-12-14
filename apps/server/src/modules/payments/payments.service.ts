import { createHash, randomInt } from 'node:crypto'
import type { Account, PrismaClient, TopupOrder } from '@prisma/client'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'
import { payGateway, resolveWebOrigin, type VerifiedWebhook } from './payos.client.js'

export const TOPUP_PACKAGES_SEED = [
  { slug: 'vnd-10000', name: '10.000đ · 80 Vàng', amountVnd: 10000, coins: 80, sortOrder: 0 },
  { slug: 'vnd-20000', name: '20.000đ · 160 Vàng', amountVnd: 20000, coins: 160, sortOrder: 1 },
  { slug: 'vnd-50000', name: '50.000đ · 400 Vàng', amountVnd: 50000, coins: 400, sortOrder: 2 },
  { slug: 'vnd-100000', name: '100.000đ · 800 Vàng', amountVnd: 100000, coins: 800, sortOrder: 3 },
  { slug: 'vnd-200000', name: '200.000đ · 1.600 Vàng', amountVnd: 200000, coins: 1600, sortOrder: 4 },
  { slug: 'vnd-500000', name: '500.000đ · 4.000 Vàng', amountVnd: 500000, coins: 4000, sortOrder: 5 }
]
export async function seedTopupPackages(db: PrismaClient) {
  for (const pkg of TOPUP_PACKAGES_SEED) {
    await db.topupPackage.upsert({
      where: { slug: pkg.slug },
      update: { name: pkg.name, amountVnd: pkg.amountVnd, coins: pkg.coins, sortOrder: pkg.sortOrder },
      create: { ...pkg, version: 1, active: true }
    })
  }
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const MAX_BALANCE = 2000000000
const pageInput = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) })

export function topupView(order: TopupOrder) {
  return {
    id: order.id,
    orderCode: order.orderCode.toString(),
    amountVnd: order.amountVnd,
    coins: order.coins,
    status: order.status,
    checkoutUrl: order.checkoutUrl,
    qrCode: order.qrCode,
    expiresAt: order.expiresAt?.toISOString() ?? null,
    paidAt: order.paidAt?.toISOString() ?? null,
    creditedAt: order.creditedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString()
  }
}
function packageView(pkg: { id: string; slug: string; name: string; amountVnd: number; coins: number; version: number; active: boolean; sortOrder: number }) {
  return { id: pkg.id, slug: pkg.slug, name: pkg.name, amountVnd: pkg.amountVnd, coins: pkg.coins, version: pkg.version, active: pkg.active, sortOrder: pkg.sortOrder }
}
function allocateOrderCode(): bigint {
  // Timestamp-derived but collision-checked by the unique constraint + retry in createTopup.
  const code = BigInt(Math.floor(Date.now() / 1000)) * 100000n + BigInt(randomInt(0, 100000))
  return code > 9007199254740991n ? code % 9007199254740991n : code
}
export function topupsEnabled(): boolean {
  return process.env.PAYOS_TOPUPS_ENABLED !== 'false'
}

export class PaymentsService {
  constructor(private readonly db: PrismaClient) {}

  async packages() {
    await seedTopupPackages(this.db)
    const rows = await this.db.topupPackage.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { amountVnd: 'asc' }] })
    return { packages: rows.map(packageView), enabled: topupsEnabled() }
  }

  private async ensureLink(order: TopupOrder): Promise<TopupOrder> {
    if (order.checkoutUrl) return order
    const gateway = payGateway()
    const origin = resolveWebOrigin()
    const minutes = Math.max(1, Number(process.env.PAYOS_TOPUP_EXPIRES_MINUTES ?? 15) || 15)
    const expiredAt = Math.floor(Date.now() / 1000) + minutes * 60
    try {
      const link = await gateway.create({
        orderCode: Number(order.orderCode),
        amount: order.amountVnd,
        description: `NAP XU ${order.orderCode.toString()}`.slice(0, 25),
        returnUrl: `${origin}/wallet?topup=success&orderId=${order.id}`,
        cancelUrl: `${origin}/wallet?topup=cancelled&orderId=${order.id}`,
        expiredAt
      })
      const updated = await this.db.topupOrder.updateMany({
        where: { id: order.id, status: { in: ['CREATING', 'PENDING'] } },
        data: {
          status: 'PENDING', paymentLinkId: link.paymentLinkId, checkoutUrl: link.checkoutUrl, qrCode: link.qrCode || null,
          expiresAt: link.expiredAt ? new Date(link.expiredAt * 1000) : new Date(expiredAt * 1000),
          providerStatus: link.status ?? 'PENDING', failureReason: null
        }
      })
      if (updated.count) return this.db.topupOrder.findUniqueOrThrow({ where: { id: order.id } })
      return this.db.topupOrder.findUniqueOrThrow({ where: { id: order.id } })
    } catch (error) {
      await this.db.topupOrder.updateMany({
        where: { id: order.id, status: 'CREATING' },
        data: { failureReason: error instanceof Error ? error.message.slice(0, 300) : 'PAYOS_CREATE_FAILED', reconcileNextAt: new Date(Date.now() + 60000) }
      }).catch(() => undefined)
      throw error
    }
  }

  async createTopup(accountId: string, body: unknown) {
    if (!topupsEnabled()) throw new PublicError(503, 'TOPUPS_DISABLED', 'Nạp Vàng tạm ngừng. Các đơn đã tạo vẫn được xử lý.')
    const input = z.strictObject({ packageId: z.string().min(1).max(80), requestId: z.string().uuid() }).parse(body)
    const requestHash = hash(input.packageId)
    let order: TopupOrder | null = await this.db.topupOrder.findUnique({ where: { accountId_requestId: { accountId, requestId: input.requestId } } })
    if (order) {
      if (order.requestHash !== requestHash) throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
      return topupView(order.checkoutUrl ? order : await this.ensureLink(order))
    }
    await seedTopupPackages(this.db)
    const pkg = await this.db.topupPackage.findFirst({ where: { active: true, OR: [{ id: input.packageId }, { slug: input.packageId }] } })
    if (!pkg) throw new PublicError(404, 'PACKAGE_NOT_FOUND', 'Gói nạp không còn được bán.')
    const pending = await this.db.topupOrder.count({ where: { accountId, status: { in: ['CREATING', 'PENDING'] } } })
    if (pending >= 5) throw new PublicError(429, 'TOO_MANY_PENDING_TOPUPS', 'Bạn đang có quá nhiều đơn chờ thanh toán.')
    for (let attempt = 0; attempt < 5 && !order; attempt++) {
      try {
        order = await this.db.topupOrder.create({
          data: {
            accountId, requestId: input.requestId, requestHash, packageId: pkg.id,
            amountVnd: pkg.amountVnd, coins: pkg.coins, packageVersion: pkg.version,
            orderCode: allocateOrderCode(), status: 'CREATING'
          }
        })
      } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: string }).code) : ''
        if (code !== 'P2002') throw error
        const raced = await this.db.topupOrder.findUnique({ where: { accountId_requestId: { accountId, requestId: input.requestId } } })
        if (raced) {
          if (raced.requestHash !== requestHash) throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
          order = raced
        }
      }
    }
    if (!order) throw new PublicError(503, 'ORDER_CODE_COLLISION', 'Không tạo được mã đơn, vui lòng thử lại.')
    return topupView(await this.ensureLink(order))
  }

  async myTopups(accountId: string, query: unknown) {
    const { page, pageSize } = pageInput.parse(query)
    const [rows, total] = await Promise.all([
      this.db.topupOrder.findMany({ where: { accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.topupOrder.count({ where: { accountId } })
    ])
    return { items: rows.map(topupView), total, page, pageSize }
  }

  async getTopup(accountId: string, id: string) {
    let order = await this.db.topupOrder.findFirst({ where: { id, accountId } })
    if (!order) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy đơn nạp.')
    if (order.status === 'CREATING' && !order.checkoutUrl) order = await this.ensureLink(order)
    // Expire locally when the link deadline passed and no payment was confirmed.
    if (order.status === 'PENDING' && order.expiresAt && order.expiresAt.getTime() <= Date.now()) {
      await this.db.topupOrder.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'EXPIRED' } })
      order = await this.db.topupOrder.findUniqueOrThrow({ where: { id: order.id } })
    }
    return topupView(order)
  }

  async cancelTopup(accountId: string, id: string) {
    const order = await this.db.topupOrder.findFirst({ where: { id, accountId } })
    if (!order) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy đơn nạp.')
    if (order.status === 'PAID' || order.creditedAt) return topupView(order)
    try { await payGateway().cancel(Number(order.orderCode)) } catch { /* link may not exist yet; local cancel still applies */ }
    await this.db.topupOrder.updateMany({ where: { id: order.id, status: { notIn: ['PAID'] } }, data: { status: 'CANCELLED', providerStatus: 'CANCELLED' } })
    return topupView(await this.db.topupOrder.findUniqueOrThrow({ where: { id: order.id } }))
  }

  /**
   * Single settlement path shared by webhook and reconciliation.
   * Credits exactly once: unique WalletTransaction.topupOrderId + idempotency key + creditedAt guard.
   */
  async settleTopup(input: { orderCode: bigint; amount: number; currency: string; paymentLinkId?: string; bankReference?: string; providerStatus: string; source: string; fingerprint: string; verified: boolean; raw: unknown; success: boolean }) {
    return serialTransaction(this.db, async tx => {
      const event = await tx.paymentEvent.create({
        data: { source: input.source, fingerprint: input.fingerprint, orderCode: input.orderCode, verified: input.verified, result: 'RECEIVED', payload: input.raw as never }
      }).catch(() => null)
      if (!event) return { result: 'DUPLICATE_EVENT' }
      const order = await tx.topupOrder.findUnique({ where: { orderCode: input.orderCode } })
      const mark = async (result: string, orderId?: string) => {
        await tx.paymentEvent.update({ where: { id: event.id }, data: { result } })
        return { result, orderId }
      }
      if (!order) return mark('UNKNOWN_ORDER')
      if (!input.success) {
        if (order.status !== 'PAID') await tx.topupOrder.update({ where: { id: order.id }, data: { providerStatus: input.providerStatus } })
        return mark('NOT_SUCCESS', order.id)
      }
      const mismatch = order.amountVnd !== input.amount || input.currency !== 'VND'
        || (order.paymentLinkId && input.paymentLinkId && order.paymentLinkId !== input.paymentLinkId)
      if (mismatch) {
        if (order.status !== 'PAID') await tx.topupOrder.update({ where: { id: order.id }, data: { status: 'REVIEW_REQUIRED', failureReason: 'Số tiền/tiền tệ/paymentLinkId không khớp đơn.', bankReference: input.bankReference ?? order.bankReference } })
        return mark('REVIEW_REQUIRED', order.id)
      }
      if (order.creditedAt) {
        if (order.status !== 'PAID') await tx.topupOrder.update({ where: { id: order.id }, data: { status: 'PAID' } })
        return mark('ALREADY_CREDITED', order.id)
      }
      await tx.wallet.upsert({ where: { accountId: order.accountId }, create: { accountId: order.accountId }, update: {} })
      const credited = await tx.wallet.updateMany({
        where: { accountId: order.accountId, balance: { lte: MAX_BALANCE - order.coins } },
        data: { balance: { increment: order.coins } }
      })
      if (!credited.count) {
        await tx.topupOrder.update({ where: { id: order.id }, data: { status: 'REVIEW_REQUIRED', failureReason: 'Vượt giới hạn số dư Vàng.' } })
        return mark('REVIEW_REQUIRED', order.id)
      }
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId: order.accountId } })
      await tx.walletTransaction.create({
        data: {
          accountId: order.accountId, amount: order.coins, balanceAfter: wallet.balance, kind: 'TOPUP',
          reason: `Nạp Vàng PayOS ${order.amountVnd.toLocaleString('vi-VN')}đ`, idempotencyKey: `payos:topup:${order.id}`,
          topupOrderId: order.id
        }
      })
      const now = new Date()
      await tx.topupOrder.update({
        where: { id: order.id },
        data: {
          status: 'PAID', providerStatus: input.providerStatus, paidAt: order.paidAt ?? now, creditedAt: now,
          paymentLinkId: order.paymentLinkId ?? input.paymentLinkId ?? null, bankReference: input.bankReference ?? order.bankReference,
          failureReason: null, reconcileNextAt: null
        }
      })
      return mark('CREDITED', order.id)
    })
  }

  async handleWebhook(body: unknown) {
    const gateway = payGateway()
    const data: VerifiedWebhook = await gateway.verify(body)
    const fingerprint = hash(JSON.stringify({ orderCode: data.orderCode, amount: data.amount, paymentLinkId: data.paymentLinkId, reference: data.reference ?? '', code: data.code }))
    const result = await this.settleTopup({
      orderCode: BigInt(data.orderCode), amount: data.amount, currency: data.currency || 'VND',
      paymentLinkId: data.paymentLinkId, bankReference: data.reference, providerStatus: data.code,
      source: gateway.mock ? 'PAYOS_MOCK_WEBHOOK' : 'PAYOS_WEBHOOK', fingerprint, verified: true, raw: body,
      success: data.code === '00'
    })
    return { received: true, ...result }
  }

  async reconcileOrder(order: TopupOrder): Promise<string> {
    const gateway = payGateway()
    await this.db.topupOrder.updateMany({ where: { id: order.id, status: { notIn: ['PAID'] } }, data: { attemptCount: { increment: 1 } } })
    if (!order.checkoutUrl) {
      await this.ensureLink(order)
      return 'LINK_RECREATED'
    }
    const link = await gateway.get(Number(order.orderCode))
    if (link.status === 'PAID') {
      const txRef = link.transactions?.[0]?.reference
      const result = await this.settleTopup({
        orderCode: order.orderCode, amount: link.amountPaid ?? order.amountVnd, currency: 'VND',
        paymentLinkId: link.paymentLinkId, bankReference: txRef, providerStatus: 'PAID',
        source: 'PAYOS_RECONCILE', fingerprint: hash(`reconcile:${order.id}:${txRef ?? link.amountPaid ?? ''}`),
        verified: true, raw: link, success: true
      })
      return result.result
    }
    if (link.status === 'CANCELLED' || link.status === 'EXPIRED' || link.status === 'FAILED') {
      await this.db.topupOrder.updateMany({
        where: { id: order.id, status: { notIn: ['PAID'] } },
        data: { status: link.status, providerStatus: link.status, reconcileNextAt: new Date(Date.now() + 3600000) }
      })
      return link.status
    }
    await this.db.topupOrder.updateMany({
      where: { id: order.id, status: { notIn: ['PAID'] } },
      data: { reconcileNextAt: new Date(Date.now() + 60000) }
    })
    return 'PENDING'
  }

  async reconcilePending(limit = 20): Promise<Array<{ id: string; result: string }>> {
    const now = new Date()
    const rows = await this.db.topupOrder.findMany({
      where: { status: { in: ['CREATING', 'PENDING'] }, OR: [{ reconcileNextAt: null }, { reconcileNextAt: { lte: now } }] },
      orderBy: [{ createdAt: 'asc' }], take: Math.min(Math.max(limit, 1), 100)
    })
    const results: Array<{ id: string; result: string }> = []
    for (const row of rows) {
      try { results.push({ id: row.id, result: await this.reconcileOrder(row) }) }
      catch (error) {
        results.push({ id: row.id, result: 'ERROR' })
        await this.db.topupOrder.updateMany({
          where: { id: row.id, status: { notIn: ['PAID'] } },
          data: { reconcileNextAt: new Date(Date.now() + 120000), failureReason: error instanceof Error ? error.message.slice(0, 300) : 'RECONCILE_FAILED' }
        }).catch(() => undefined)
      }
    }
    return results
  }

  // ---- Admin ----
  async adminOrders(query: unknown) {
    const { page, pageSize } = pageInput.parse(query)
    const [items, total] = await Promise.all([
      this.db.topupOrder.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.topupOrder.count()
    ])
    const paid = await this.db.topupOrder.aggregate({ where: { status: 'PAID' }, _sum: { amountVnd: true, coins: true } })
    return { items: items.map(topupView), total, page, pageSize, statsVnd: paid._sum.amountVnd ?? 0, statsCoinsCredited: paid._sum.coins ?? 0 }
  }

  async adminReconcile(actor: Account, id: string) {
    requireAdmin(actor)
    const order = await this.db.topupOrder.findUnique({ where: { id } })
    if (!order) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy đơn nạp.')
    const result = await this.reconcileOrder(order)
    await this.db.auditLog.create({ data: { actorId: actor.id, action: 'TOPUP_RECONCILE', targetId: id, details: { result } } })
    return { result, order: topupView(await this.db.topupOrder.findUniqueOrThrow({ where: { id } })) }
  }

  async savePackage(actor: Account, body: unknown, id?: string) {
    requireAdmin(actor)
    const schema = z.strictObject({
      slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,59}$/).optional(),
      name: z.string().trim().min(2).max(80).optional(),
      amountVnd: z.number().int().min(1000).max(100000000).optional(),
      coins: z.number().int().min(1).max(10000000).optional(),
      active: z.boolean().optional(), sortOrder: z.number().int().min(0).max(10000).optional()
    })
    const data = schema.parse(body)
    if (!id && (!data.slug || !data.name || data.amountVnd === undefined || data.coins === undefined))
      throw new PublicError(400, 'VALIDATION', 'Thiếu slug/tên/số tiền/số Vàng cho gói nạp.')
    if (id) {
      const before = await this.db.topupPackage.findUnique({ where: { id } })
      if (!before) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy gói nạp.')
      const priceChanged = (data.amountVnd !== undefined && data.amountVnd !== before.amountVnd) || (data.coins !== undefined && data.coins !== before.coins)
      const updated = await this.db.topupPackage.update({ where: { id }, data: { ...data, ...(priceChanged ? { version: { increment: 1 } } : {}) } })
      await this.db.auditLog.create({ data: { actorId: actor.id, action: 'TOPUP_PACKAGE_UPDATE', targetId: id, details: { before: { amountVnd: before.amountVnd, coins: before.coins, version: before.version }, after: { amountVnd: updated.amountVnd, coins: updated.coins, version: updated.version } } } })
      return packageView(updated)
    }
    const created = await this.db.topupPackage.create({ data: { slug: data.slug!, name: data.name!, amountVnd: data.amountVnd!, coins: data.coins!, active: data.active ?? true, sortOrder: data.sortOrder ?? 0 } })
    await this.db.auditLog.create({ data: { actorId: actor.id, action: 'TOPUP_PACKAGE_CREATE', targetId: created.id, details: { slug: created.slug, amountVnd: created.amountVnd, coins: created.coins } } })
    return packageView(created)
  }
}
