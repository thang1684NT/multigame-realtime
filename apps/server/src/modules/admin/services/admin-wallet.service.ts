import { createHash } from 'node:crypto'
import type { Account, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { requireAdmin, skinView, searchText } from '../../cosmetics/cosmetics.service.js'
import { pageQuery } from '../../cosmetics/cosmetics.schemas.js'

const selection = z
  .strictObject({
    skinIds: z.array(z.string().uuid()).min(1).max(100).optional(),
    collection: z.string().trim().min(1).max(80).optional()
  })
  .refine((i) => Boolean(i.skinIds) !== Boolean(i.collection), 'Chọn skin hoặc một bộ sưu tập.')
export class AdminWalletService {
  constructor(private readonly db: PrismaClient) {}
  async summary() {
    const [wallet, transactions, gifts, collections] = await Promise.all([
      this.db.wallet.aggregate({ _sum: { balance: true }, _count: true }),
      this.db.walletTransaction.aggregate({
        where: { kind: 'PURCHASE' },
        _sum: { amount: true },
        _count: true
      }),
      this.db.walletTransaction.count({ where: { kind: 'SKIN_GIFT' } }),
      this.db.skinItem.groupBy({
        by: ['collection'],
        where: { collection: { not: '' } },
        _count: true,
        orderBy: { collection: 'asc' }
      })
    ])
    return {
      balance: wallet._sum.balance ?? 0,
      wallets: wallet._count,
      spentCoins: -(transactions._sum.amount ?? 0),
      purchases: transactions._count,
      gifts,
      collections: collections.map((c) => ({ name: c.collection, count: c._count }))
    }
  }
  async ledger(query: unknown) {
    const i = pageQuery
      .extend({
        accountId: z.string().uuid().optional(),
        kind: z.enum(['PURCHASE', 'ADMIN_ADJUSTMENT', 'SKIN_GIFT']).optional(),
        q: z.string().trim().max(80).optional()
      })
      .parse(query)
    const where = {
      ...(i.accountId ? { accountId: i.accountId } : {}),
      ...(i.kind ? { kind: i.kind } : {}),
      ...(i.q
        ? {
            OR: [
              { reason: searchText(i.q) },
              { account: { displayName: searchText(i.q) } },
              { account: { username: searchText(i.q) } }
            ]
          }
        : {})
    }
    const [items, total] = await Promise.all([
      this.db.walletTransaction.findMany({
        where,
        select: {
          id: true,
          accountId: true,
          amount: true,
          balanceAfter: true,
          kind: true,
          reason: true,
          createdAt: true,
          account: { select: { displayName: true, username: true } }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (i.page - 1) * i.pageSize,
        take: i.pageSize
      }),
      this.db.walletTransaction.count({ where })
    ])
    return {
      items,
      total,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(total / i.pageSize)
    }
  }
  async preview(accountId: string, body: unknown) {
    const i = selection.parse(body),
      user = await this.db.account.findUnique({
        where: { id: accountId },
        select: { id: true, displayName: true, isGuest: true }
      })
    if (!user || user.isGuest)
      throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chọn một tài khoản đã đăng ký.')
    const items = await this.db.skinItem.findMany({
      where: i.skinIds ? { id: { in: [...new Set(i.skinIds)] } } : { collection: i.collection },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 101
    })
    if (
      !items.length ||
      items.length > 100 ||
      (i.skinIds && items.length !== new Set(i.skinIds).size)
    )
      throw new PublicError(
        400,
        'GIFT_SELECTION',
        'Danh sách skin không hợp lệ hoặc vượt 100 vật phẩm.'
      )
    const owned = new Set(
      (
        await this.db.ownedSkin.findMany({
          where: { accountId, skinId: { in: items.map((s) => s.id) } },
          select: { skinId: true }
        })
      ).map((s) => s.skinId)
    )
    return {
      user: { id: user.id, displayName: user.displayName },
      items: items.map((s) => ({ skin: skinView(s), owned: owned.has(s.id) })),
      added: items.length - owned.size,
      skipped: owned.size
    }
  }
  async gift(actor: Account, accountId: string, body: unknown) {
    requireAdmin(actor)
    const i = z
      .strictObject({
        skinIds: z.array(z.string().uuid()).min(1).max(100),
        reason: z.string().trim().min(3).max(300),
        requestId: z.string().uuid()
      })
      .parse(body)
    const ids = [...new Set(i.skinIds)].sort(),
      key = `gift:${actor.id}:${i.requestId}`
    const signature = createHash('sha256')
      .update(JSON.stringify({ accountId, ids, reason: i.reason }))
      .digest('hex')
    return serialTransaction(this.db, async (tx) => {
      const prior = await tx.walletTransaction.findUnique({ where: { idempotencyKey: key } })
      if (prior) {
        const log = await tx.auditLog.findUniqueOrThrow({ where: { id: prior.id } }),
          detail = log.details as { signature?: string; added?: number; skipped?: number }
        if (detail.signature !== signature)
          throw new PublicError(
            409,
            'REQUEST_CONFLICT',
            'Mã thao tác đã được dùng với nội dung khác.'
          )
        return { added: detail.added ?? 0, skipped: detail.skipped ?? 0, replayed: true }
      }
      const user = await tx.account.findUnique({ where: { id: accountId } })
      if (!user || user.isGuest)
        throw new PublicError(
          400,
          'REGISTERED_ACCOUNT_REQUIRED',
          'Chỉ tặng skin cho tài khoản đã đăng ký.'
        )
      if ((await tx.skinItem.count({ where: { id: { in: ids } } })) !== ids.length)
        throw new PublicError(
          400,
          'GIFT_SELECTION',
          'Một skin đã không còn tồn tại. Vui lòng xem lại quà tặng.'
        )
      let added = 0
      for (const skinId of ids) {
        if (
          !(await tx.ownedSkin.findUnique({ where: { accountId_skinId: { accountId, skinId } } }))
        ) {
          await tx.ownedSkin.create({ data: { accountId, skinId, paid: 0 } })
          added++
        }
      }
      const wallet = await tx.wallet.upsert({
        where: { accountId },
        create: { accountId },
        update: {}
      })
      const entry = await tx.walletTransaction.create({
        data: {
          accountId,
          amount: 0,
          balanceAfter: wallet.balance,
          kind: 'SKIN_GIFT',
          reason: i.reason,
          idempotencyKey: key
        }
      })
      const skipped = ids.length - added
      await tx.auditLog.create({
        data: {
          id: entry.id,
          actorId: actor.id,
          action: 'SKIN_GIFT',
          targetId: accountId,
          details: { skinIds: ids, reason: i.reason, added, skipped, signature }
        }
      })
      return { added, skipped, replayed: false }
    })
  }
}
