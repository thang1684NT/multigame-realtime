import { Prisma, type Account, type PrismaClient, type SkinItem as SkinRecord } from '@prisma/client'
import type { SkinItem, SkinLoadout } from '@multigame/contracts/cosmetics'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { pageQuery, skinCategory, skinInput, skinTheme } from './cosmetics.schemas.js'

export const searchText = (value: string): Prisma.StringFilter =>
  process.env.VITEST || process.env.LOCAL_TEST_DATABASE
    ? { contains: value }
    : { contains: value, mode: 'insensitive' }

export function skinView(skin: SkinRecord): SkinItem {
  return {
    ...skin,
    category: skinCategory.parse(skin.category),
    rarity: z.enum(['COMMON', 'RARE', 'EPIC', 'LEGENDARY']).parse(skin.rarity),
    theme: skinTheme.parse(skin.theme),
    createdAt: skin.createdAt.toISOString(), updatedAt: skin.updatedAt.toISOString()
  }
}
export function requireAdmin(actor: Account) {
  if (actor.role !== 'ADMIN') throw new PublicError(403, 'ADMIN_REQUIRED', 'Chỉ quản trị viên được thực hiện thao tác này.')
}

export class CosmeticsService {
  constructor(private readonly db: PrismaClient) {}

  async catalog(query: unknown, admin = false) {
    const input = pageQuery.extend({
      category: skinCategory.optional(), q: z.string().trim().max(80).optional(),
      status: z.enum(['all', 'active', 'hidden']).default('all')
    }).parse(query)
    const where: Prisma.SkinItemWhereInput = {
      ...(!admin || input.status === 'active' ? { active: true } : input.status === 'hidden' ? { active: false } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(input.q ? { OR: [{ name: searchText(input.q) }, { slug: searchText(input.q) }, { collection: searchText(input.q) }] } : {})
    }
    const [items, total] = await Promise.all([
      this.db.skinItem.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      this.db.skinItem.count({ where })
    ])
    return { items: items.map(skinView), total, page: input.page, pageSize: input.pageSize }
  }

  async appearance(accountId: string): Promise<SkinLoadout> {
    const equipped = await this.db.equippedSkin.findMany({ where: { accountId }, include: { skin: true } })
    return Object.fromEntries(equipped.map(entry => [entry.category, skinView(entry.skin)]))
  }

  async inventory(accountId: string) {
    const [wallet, owned, equipped] = await Promise.all([
      this.db.wallet.findUnique({ where: { accountId } }),
      this.db.ownedSkin.findMany({ where: { accountId }, include: { skin: true }, orderBy: [{ acquiredAt: 'desc' }, { id: 'asc' }] }),
      this.appearance(accountId)
    ])
    return { balance: wallet?.balance ?? 0, items: owned.map(entry => ({ skin: skinView(entry.skin), acquiredAt: entry.acquiredAt.toISOString(), paid: entry.paid })), equipped }
  }

  async purchase(accountId: string, body: unknown) {
    const { skinId } = z.strictObject({ skinId: z.string().uuid() }).parse(body)
    return serialTransaction(this.db, async tx => {
      const owned = await tx.ownedSkin.findUnique({ where: { accountId_skinId: { accountId, skinId } } })
      if (owned) return { alreadyOwned: true, balance: (await tx.wallet.findUnique({ where: { accountId } }))?.balance ?? 0 }
      const skin = await tx.skinItem.findUnique({ where: { id: skinId } })
      if (!skin?.active) throw new PublicError(404, 'SKIN_UNAVAILABLE', 'Skin không còn được bán.')
      await tx.wallet.upsert({ where: { accountId }, create: { accountId }, update: {} })
      const paid = await tx.wallet.updateMany({ where: { accountId, balance: { gte: skin.price } }, data: { balance: { decrement: skin.price } } })
      if (!paid.count) throw new PublicError(409, 'INSUFFICIENT_COINS', 'Bạn chưa đủ xu để mua skin này.')
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId } })
      await tx.ownedSkin.create({ data: { accountId, skinId, paid: skin.price } })
      await tx.walletTransaction.create({ data: {
        accountId, amount: -skin.price, balanceAfter: wallet.balance, kind: 'PURCHASE',
        reason: 'Mua skin: ' + skin.name, idempotencyKey: `purchase:${accountId}:${skinId}`
      } })
      return { alreadyOwned: false, balance: wallet.balance }
    })
  }

  async equip(accountId: string, body: unknown) {
    const input = z.strictObject({ category: skinCategory, skinId: z.string().uuid().nullable() }).parse(body)
    return this.equipLoadout(accountId, { items: [input] })
  }

  async equipLoadout(accountId: string, body: unknown) {
    const { items } = z.strictObject({ items: z.array(z.strictObject({
      category: skinCategory, skinId: z.string().uuid().nullable()
    })).min(1).max(14).refine(items => new Set(items.map(item => item.category)).size === items.length, 'Mỗi vị trí chỉ được chọn một skin.') }).parse(body)
    return serialTransaction(this.db, async tx => {
      const skinIds = items.flatMap(item => item.skinId ? [item.skinId] : [])
      const owned = await tx.ownedSkin.findMany({ where: { accountId, skinId: { in: skinIds } }, include: { skin: true } })
      for (const item of items) {
        if (!item.skinId) continue
        const entry = owned.find(entry => entry.skinId === item.skinId)
        if (!entry) throw new PublicError(403, 'SKIN_NOT_OWNED', 'Bạn cần sở hữu skin trước khi trang bị.')
        if (entry.skin.category !== item.category) throw new PublicError(400, 'SKIN_CATEGORY', 'Skin không thuộc vị trí trang bị này.')
      }
      for (const item of items) {
        if (item.skinId === null) await tx.equippedSkin.deleteMany({ where: { accountId, category: item.category } })
        else await tx.equippedSkin.upsert({
          where: { accountId_category: { accountId, category: item.category } },
          create: { accountId, category: item.category, skinId: item.skinId }, update: { skinId: item.skinId }
        })
      }
      const equipped = await tx.equippedSkin.findMany({ where: { accountId }, include: { skin: true } })
      return Object.fromEntries(equipped.map(entry => [entry.category, skinView(entry.skin)])) as SkinLoadout
    })
  }

  async ledger(accountId: string, query: unknown) {
    const { page, pageSize } = pageQuery.parse(query)
    const [items, total] = await Promise.all([
      this.db.walletTransaction.findMany({ where: { accountId }, select: { id: true, amount: true, balanceAfter: true, kind: true, reason: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.walletTransaction.count({ where: { accountId } })
    ])
    return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) }
  }

  async saveSkin(actor: Account, body: unknown, id?: string) {
    requireAdmin(actor)
    const data = id ? skinInput.partial().parse(body) : skinInput.parse(body)
    return serialTransaction(this.db, async tx => {
      let before: SkinRecord | null = null
      if (id) {
        before = await tx.skinItem.findUnique({ where: { id } })
        if (!before) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy skin.')
        if (data.category && data.category !== before.category && await tx.ownedSkin.count({ where: { skinId: id } }))
          throw new PublicError(409, 'SKIN_HAS_OWNERS', 'Skin đã có người mua nên không thể đổi loại.')
      }
      const skin = id
        ? await tx.skinItem.update({ where: { id }, data: data as Prisma.SkinItemUpdateInput })
        : await tx.skinItem.create({ data: data as Prisma.SkinItemCreateInput })
      await tx.auditLog.create({ data: {
        actorId: actor.id, action: id ? 'SKIN_UPDATE' : 'SKIN_CREATE', targetId: skin.id,
        details: { name: skin.name, category: skin.category, price: skin.price, active: skin.active,
          ...(before ? { before: { price: before.price, active: before.active } } : {}) }
      } })
      return skinView(skin)
    })
  }

  async adjustCoins(actor: Account, accountId: string, body: unknown) {
    requireAdmin(actor)
    const input = z.strictObject({ amount: z.number().int().min(-1000000).max(1000000).refine(value => value !== 0), reason: z.string().trim().min(3).max(300), requestId: z.string().uuid() }).parse(body)
    const key = `admin:${actor.id}:${input.requestId}`
    return serialTransaction(this.db, async tx => {
      const previous = await tx.walletTransaction.findUnique({ where: { idempotencyKey: key } })
      if (previous) {
        if (previous.accountId !== accountId || previous.amount !== input.amount || previous.reason !== input.reason)
          throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
        return { balance: (await tx.wallet.findUniqueOrThrow({ where: { accountId } })).balance, replayed: true }
      }
      const account = await tx.account.findUnique({ where: { id: accountId } })
      if (!account || account.isGuest) throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ cấp xu cho tài khoản đã đăng ký.')
      await tx.wallet.upsert({ where: { accountId }, create: { accountId }, update: {} })
      const changed = await tx.wallet.updateMany({ where: { accountId, balance: { gte: Math.max(0, -input.amount), lte: 2000000000 - Math.max(0, input.amount) } }, data: { balance: { increment: input.amount } } })
      if (!changed.count) throw new PublicError(409, 'INVALID_BALANCE', 'Số xu sau điều chỉnh không hợp lệ.')
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId } })
      await tx.walletTransaction.create({ data: { accountId, amount: input.amount, balanceAfter: wallet.balance, kind: 'ADMIN_ADJUSTMENT', reason: input.reason, idempotencyKey: key } })
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'WALLET_ADJUST', targetId: accountId, details: { amount: input.amount, reason: input.reason, balanceAfter: wallet.balance } } })
      return { balance: wallet.balance, replayed: false }
    })
  }
}
