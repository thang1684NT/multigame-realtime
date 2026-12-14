import { createHash } from 'node:crypto'
import { Prisma, type Account, type PrismaClient, type SkinItem as SkinRecord, type SkinBundle } from '@prisma/client'
import type { SkinBundle as SkinBundleView, SkinGame, SkinItem, SkinLoadout } from '@multigame/contracts/cosmetics'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { pageQuery, skinCategory, skinInput, skinTheme } from './cosmetics.schemas.js'
import { ensureXuWallet } from '../xu/xu.service.js'

export type SkinCategoryValue = z.infer<typeof skinCategory>
export function gameOfCategory(category: string): SkinGame {
  if (category.startsWith('UNO_')) return 'UNO'
  return category.startsWith('XQ_') ? 'XIANGQI' : 'CHESS'
}
export function skinGameOf(skin: Pick<SkinRecord, 'game' | 'category'>): SkinGame {
  return (skin.game === 'XIANGQI' || skin.game === 'CHESS' || skin.game === 'UNO' ? skin.game : gameOfCategory(skin.category)) as SkinGame
}
const bundleGameSchema = z.enum(['CHESS', 'XIANGQI', 'UNO'])
function completionPriceFor(price: number, items: Array<{ weight: number }>, ownedSkinIds: Set<string>, itemSkinIds: Array<{ skinId: string; weight: number }>): number {
  const totalWeight = items.reduce((sum, item) => sum + Math.max(1, item.weight), 0) || 1
  const missingWeight = itemSkinIds.filter(item => !ownedSkinIds.has(item.skinId)).reduce((sum, item) => sum + Math.max(1, item.weight), 0)
  return missingWeight === 0 ? 0 : Math.ceil(price * missingWeight / totalWeight)
}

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

  async appearance(accountId: string, game?: string): Promise<SkinLoadout> {
    const equipped = await this.db.equippedSkin.findMany({ where: { accountId }, include: { skin: true } })
    const rows = game === 'CHESS' || game === 'XIANGQI' || game === 'UNO'
      ? equipped.filter(entry => skinGameOf(entry.skin) === game || gameOfCategory(entry.category) === game)
      : equipped
    return Object.fromEntries(rows.map(entry => [entry.category, skinView(entry.skin)]))
  }

  /** Idempotently recognize legacy full-set owners as bundle owners (free, no coins moved). */
  async backfillLegacyBundles(accountId: string) {
    const bundles = await this.db.skinBundle.findMany({ where: { active: true }, include: { items: true } })
    if (!bundles.length) return
    const owned = await this.db.ownedSkin.findMany({ where: { accountId }, select: { skinId: true } })
    const ownedIds = new Set(owned.map(entry => entry.skinId))
    // One batched insert instead of a network round-trip per bundle (the cloud DB is ~50-100ms away).
    const legacyBundleIds = bundles
      .filter(bundle => bundle.items.length && bundle.items.every(item => ownedIds.has(item.skinId)))
      .map(bundle => bundle.id)
    if (legacyBundleIds.length) {
      const already = await this.db.ownedBundle.findMany({ where: { accountId, bundleId: { in: legacyBundleIds } }, select: { bundleId: true } })
      const known = new Set(already.map(entry => entry.bundleId))
      const missing = legacyBundleIds.filter(id => !known.has(id))
      if (missing.length) {
        await this.db.ownedBundle.createMany({
          data: missing.map(bundleId => ({ accountId, bundleId, source: 'LEGACY' }))
        }).catch(() => undefined)
      }
    }
  }

  private bundleView(bundle: SkinBundle & { items: Array<{ skin: SkinRecord; category: string; weight: number }> }, ownedSkinIds: Set<string>, ownedBundleIds: Set<string>, equippedCategories: Set<string>): SkinBundleView {
    const sorted = [...bundle.items].sort((a, b) => a.skin.sortOrder - b.skin.sortOrder || a.skin.name.localeCompare(b.skin.name))
    const ownedCount = sorted.filter(item => ownedSkinIds.has(item.skin.id)).length
    const owned = ownedBundleIds.has(bundle.id) || (sorted.length > 0 && ownedCount === sorted.length)
    return {
      id: bundle.id, slug: bundle.slug, game: bundle.game as SkinGame, name: bundle.name, description: bundle.description,
      rarity: z.enum(['COMMON', 'RARE', 'EPIC', 'LEGENDARY']).parse(bundle.rarity), price: bundle.price, version: bundle.version,
      active: bundle.active, previewImage: bundle.previewImage, sortOrder: bundle.sortOrder,
      items: sorted.map(item => skinView(item.skin)), owned, ownedCount, missingCount: sorted.length - ownedCount,
      completionPrice: owned ? 0 : completionPriceFor(bundle.price, sorted.map(i => ({ weight: i.weight })), ownedSkinIds, sorted.map(i => ({ skinId: i.skin.id, weight: i.weight }))),
      equipped: sorted.length > 0 && sorted.every(item => equippedCategories.has(item.category) && bundle.game === skinGameOf(item.skin)),
      createdAt: bundle.createdAt.toISOString(), updatedAt: bundle.updatedAt.toISOString()
    }
  }

  async listBundles(game: unknown, accountId?: string, admin = false) {
    const parsedGame = game ? bundleGameSchema.parse(game) : undefined
    if (accountId) await this.backfillLegacyBundles(accountId)
    const bundles = await this.db.skinBundle.findMany({
      where: { ...(parsedGame ? { game: parsedGame } : {}), ...(admin ? {} : { active: true }) },
      include: { items: { include: { skin: true } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }]
    })
    const [ownedSkins, ownedBundles, equipped] = accountId ? await Promise.all([
      this.db.ownedSkin.findMany({ where: { accountId }, select: { skinId: true } }),
      this.db.ownedBundle.findMany({ where: { accountId }, select: { bundleId: true } }),
      this.db.equippedSkin.findMany({ where: { accountId }, select: { category: true, game: true } })
    ]) : [[] as Array<{ skinId: string }>, [] as Array<{ bundleId: string }>, [] as Array<{ category: string; game: string }>]
    const ownedSkinIds = new Set(ownedSkins.map(e => e.skinId)), ownedBundleIds = new Set(ownedBundles.map(e => e.bundleId))
    const equippedByGame: Record<string, Set<string>> = {}
    for (const entry of equipped) {
      const g = entry.game === 'CHESS' || entry.game === 'XIANGQI' || entry.game === 'UNO' ? entry.game : gameOfCategory(entry.category)
      ;(equippedByGame[g] ??= new Set()).add(entry.category)
    }
    return bundles.map(bundle => this.bundleView(bundle, ownedSkinIds, ownedBundleIds, equippedByGame[bundle.game] ?? new Set()))
  }

  async inventory(accountId: string, game?: string) {
    const [wallet, xuWallet, owned, equippedKnown, bundles] = await Promise.all([
      this.db.wallet.findUnique({ where: { accountId } }),
      this.db.xuWallet.findUnique({ where: { accountId } }),
      this.db.ownedSkin.findMany({ where: { accountId }, include: { skin: true }, orderBy: [{ acquiredAt: 'desc' }, { id: 'asc' }] }),
      this.appearance(accountId),
      this.listBundles(game || undefined, accountId)
    ])
    const forGame = (key: SkinGame) => Object.fromEntries(Object.entries(equippedKnown).filter(([category]) => gameOfCategory(category) === key))
    const equippedChess = forGame('CHESS'), equippedXiangqi = forGame('XIANGQI'), equippedUno = forGame('UNO')
    const items = owned.filter(entry => !game || skinGameOf(entry.skin) === game)
    return {
      balance: wallet?.balance ?? 0,
      xuBalance: xuWallet?.balance ?? 0,
      items: items.map(entry => ({ skin: skinView(entry.skin), acquiredAt: entry.acquiredAt.toISOString(), paid: entry.paid })),
      equipped: game === 'CHESS' ? equippedChess : game === 'XIANGQI' ? equippedXiangqi : game === 'UNO' ? equippedUno : equippedKnown,
      equippedByGame: { CHESS: equippedChess, XIANGQI: equippedXiangqi, UNO: equippedUno },
      bundles
    }
  }

  async purchase(accountId: string, body: unknown) {
    const { skinId, paymentMethod } = z.strictObject({
      skinId: z.string().uuid(),
      paymentMethod: z.enum(['VANG', 'XU']).default('VANG')
    }).parse(body)
    return serialTransaction(this.db, async tx => {
      const owned = await tx.ownedSkin.findUnique({ where: { accountId_skinId: { accountId, skinId } } })
      if (owned) return {
        alreadyOwned: true,
        balance: (await tx.wallet.findUnique({ where: { accountId } }))?.balance ?? 0,
        xuBalance: (await tx.xuWallet.findUnique({ where: { accountId } }))?.balance ?? 0
      }
      const skin = await tx.skinItem.findUnique({ where: { id: skinId } })
      if (!skin?.active) throw new PublicError(404, 'SKIN_UNAVAILABLE', 'Skin không còn được bán.')
      if (!skin.sellIndividually) throw new PublicError(409, 'BUNDLE_ONLY', 'Vật phẩm này chỉ bán theo bộ trong cửa hàng.')
      if (paymentMethod === 'XU') {
        if (!skin.acceptsXu || skin.xuPrice <= 0)
          throw new PublicError(409, 'XU_NOT_ACCEPTED', 'Skin này chỉ mua được bằng Vàng.')
        await ensureXuWallet(tx, accountId)
        const charged = await tx.xuWallet.updateMany({
          where: { accountId, balance: { gte: skin.xuPrice } },
          data: { balance: { decrement: skin.xuPrice } }
        })
        if (!charged.count) throw new PublicError(409, 'INSUFFICIENT_XU', `Bạn chưa đủ Xu để mua skin này. Cần ${skin.xuPrice} Xu.`)
        const xuWallet = await tx.xuWallet.findUniqueOrThrow({ where: { accountId } })
        await tx.ownedSkin.create({ data: { accountId, skinId, paid: skin.xuPrice } })
        await tx.xuTransaction.create({
          data: {
            accountId, amount: -skin.xuPrice, balanceAfter: xuWallet.balance, kind: 'SKIN_PURCHASE_XU',
            reason: 'Mua skin bằng Xu: ' + skin.name, idempotencyKey: `xu-skin:${accountId}:${skinId}`
          }
        })
        return {
          alreadyOwned: false,
          balance: (await tx.wallet.findUnique({ where: { accountId } }))?.balance ?? 0,
          xuBalance: xuWallet.balance
        }
      }
      await tx.wallet.upsert({ where: { accountId }, create: { accountId }, update: {} })
      const paid = await tx.wallet.updateMany({ where: { accountId, balance: { gte: skin.price } }, data: { balance: { decrement: skin.price } } })
      if (!paid.count) throw new PublicError(409, 'INSUFFICIENT_COINS', 'Bạn chưa đủ Vàng để mua skin này.')
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId } })
      await tx.ownedSkin.create({ data: { accountId, skinId, paid: skin.price } })
      await tx.walletTransaction.create({ data: {
        accountId, amount: -skin.price, balanceAfter: wallet.balance, kind: 'PURCHASE',
        reason: 'Mua skin: ' + skin.name, idempotencyKey: `purchase:${accountId}:${skinId}`
      } })
      return {
        alreadyOwned: false, balance: wallet.balance,
        xuBalance: (await tx.xuWallet.findUnique({ where: { accountId } }))?.balance ?? 0
      }
    })
  }

  async equip(accountId: string, body: unknown) {
    const input = z.strictObject({ category: skinCategory, skinId: z.string().uuid().nullable(), game: bundleGameSchema.optional() }).parse(body)
    return this.equipLoadout(accountId, { items: [input] })
  }

  async equipLoadout(accountId: string, body: unknown) {
    const parsed = z.strictObject({
      game: bundleGameSchema.optional(),
      items: z.array(z.strictObject({
        category: skinCategory, skinId: z.string().uuid().nullable(), game: bundleGameSchema.optional()
      })).min(1).max(skinCategory.options.length).refine(items => new Set(items.map(item => item.category)).size === items.length, 'Mỗi vị trí chỉ được chọn một skin.')
    }).parse(body)
    const items = parsed.items.map(item => ({ ...item, game: item.game ?? parsed.game ?? gameOfCategory(item.category) }))
    for (const item of items) {
      if (gameOfCategory(item.category) !== item.game)
        throw new PublicError(400, 'SKIN_GAME', 'Vị trí không thuộc game đã chọn.')
    }
    return serialTransaction(this.db, async tx => {
      const skinIds = items.flatMap(item => item.skinId ? [item.skinId] : [])
      const owned = await tx.ownedSkin.findMany({ where: { accountId, skinId: { in: skinIds } }, include: { skin: true } })
      for (const item of items) {
        if (!item.skinId) continue
        const entry = owned.find(entry => entry.skinId === item.skinId)
        if (!entry) throw new PublicError(403, 'SKIN_NOT_OWNED', 'Bạn cần sở hữu skin trước khi trang bị.')
        if (entry.skin.category !== item.category) throw new PublicError(400, 'SKIN_CATEGORY', 'Skin không thuộc vị trí trang bị này.')
        if (skinGameOf(entry.skin) !== item.game) throw new PublicError(400, 'SKIN_GAME', 'Skin không thuộc game đang trang bị.')
      }
      const removed = items.filter(item => item.skinId === null).map(item => item.category)
      if (removed.length) await tx.equippedSkin.deleteMany({ where: { accountId, category: { in: removed } } })
      for (const item of items) {
        if (item.skinId !== null) await tx.equippedSkin.upsert({
          where: { accountId_game_category: { accountId, game: item.game, category: item.category } },
          create: { accountId, game: item.game, category: item.category, skinId: item.skinId }, update: { skinId: item.skinId }
        })
      }
      const equipped = await tx.equippedSkin.findMany({ where: { accountId, game: items[0].game }, include: { skin: true } })
      // Legacy rows (game="") for this game's categories are included when no explicit game rows exist.
      const legacy = items.length ? await tx.equippedSkin.findMany({ where: { accountId, game: '' }, include: { skin: true } }) : []
      const merged = [...legacy.filter(entry => gameOfCategory(entry.category) === items[0].game), ...equipped]
      return Object.fromEntries(merged.map(entry => [entry.category, skinView(entry.skin)])) as SkinLoadout
    })
  }

  async equipBundle(accountId: string, bundleId: string) {
    return serialTransaction(this.db, async tx => {
      const bundle = await tx.skinBundle.findUnique({ where: { id: bundleId }, include: { items: { include: { skin: true } } } })
      if (!bundle) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy bộ skin.')
      const ownedBundle = await tx.ownedBundle.findUnique({ where: { accountId_bundleId: { accountId, bundleId } } })
      const owned = await tx.ownedSkin.findMany({ where: { accountId, skinId: { in: bundle.items.map(item => item.skinId) } } })
      const ownsAll = bundle.items.length > 0 && bundle.items.every(item => owned.some(entry => entry.skinId === item.skinId))
      if (!ownedBundle && !ownsAll) throw new PublicError(403, 'BUNDLE_NOT_OWNED', 'Bạn chưa sở hữu bộ skin này.')
      for (const item of bundle.items) {
        if (skinGameOf(item.skin) !== bundle.game) throw new PublicError(400, 'SKIN_GAME', 'Thành phần không thuộc game của bộ.')
        await tx.equippedSkin.upsert({
          where: { accountId_game_category: { accountId, game: bundle.game, category: item.category } },
          create: { accountId, game: bundle.game, category: item.category, skinId: item.skinId }, update: { skinId: item.skinId }
        })
      }
      const equipped = await tx.equippedSkin.findMany({ where: { accountId, game: bundle.game }, include: { skin: true } })
      return Object.fromEntries(equipped.map(entry => [entry.category, skinView(entry.skin)])) as SkinLoadout
    })
  }

  async quoteBundle(accountId: string | undefined, bundleId: string) {
    const bundle = await this.db.skinBundle.findUnique({ where: { id: bundleId }, include: { items: true } })
    if (!bundle) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy bộ skin.')
    if (!bundle.active && accountId) {
      // Hidden bundles can still be quoted for owners; pricing handled below.
    } else if (!bundle.active) throw new PublicError(404, 'BUNDLE_UNAVAILABLE', 'Bộ skin không còn được bán.')
    let ownedIds = new Set<string>()
    let ownsBundle = false
    let balance = 0
    if (accountId) {
      await this.backfillLegacyBundles(accountId)
      const [ownedSkins, ownedBundle, wallet] = await Promise.all([
        this.db.ownedSkin.findMany({ where: { accountId }, select: { skinId: true } }),
        this.db.ownedBundle.findUnique({ where: { accountId_bundleId: { accountId, bundleId } } }),
        this.db.wallet.findUnique({ where: { accountId } })
      ])
      ownedIds = new Set(ownedSkins.map(e => e.skinId)); ownsBundle = Boolean(ownedBundle); balance = wallet?.balance ?? 0
    }
    const alreadyOwnedCount = bundle.items.filter(item => ownedIds.has(item.skinId)).length
    const missingCount = bundle.items.length - alreadyOwnedCount
    const payable = ownsBundle || missingCount === 0 ? 0 : completionPriceFor(bundle.price, bundle.items, ownedIds, bundle.items.map(i => ({ skinId: i.skinId, weight: i.weight })))
    return {
      bundleId, listPrice: bundle.price, discount: bundle.price - payable, payable,
      alreadyOwnedCount, missingCount, balance, missingCoins: Math.max(0, payable - balance),
      owned: ownsBundle || missingCount === 0, expiresInSeconds: 300
    }
  }

  async purchaseBundle(accountId: string, bundleId: string, body: unknown) {
    const { requestId } = z.strictObject({ requestId: z.string().uuid() }).parse(body)
    const requestHash = createHash('sha256').update(`${bundleId}`).digest('hex')
    return serialTransaction(this.db, async tx => {
      const previous = await tx.bundlePurchase.findUnique({ where: { accountId_requestId: { accountId, requestId } } })
      if (previous) {
        if (previous.requestHash !== requestHash) throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
        return { alreadyOwned: true, replayed: true, paid: previous.paidAmount, balance: (await tx.wallet.findUnique({ where: { accountId } }))?.balance ?? 0, purchaseId: previous.id }
      }
      const bundle = await tx.skinBundle.findUnique({ where: { id: bundleId }, include: { items: { include: { skin: true } } } })
      if (!bundle?.active) throw new PublicError(404, 'BUNDLE_UNAVAILABLE', 'Bộ skin không còn được bán.')
      if (!bundle.items.length) throw new PublicError(409, 'BUNDLE_EMPTY', 'Bộ skin chưa có thành phần.')
      for (const item of bundle.items) if (skinGameOf(item.skin) !== bundle.game) throw new PublicError(400, 'SKIN_GAME', 'Thành phần không thuộc game của bộ.')
      await tx.wallet.upsert({ where: { accountId }, create: { accountId }, update: {} })
      const ownedBefore = await tx.ownedSkin.findMany({ where: { accountId, skinId: { in: bundle.items.map(i => i.skinId) } }, select: { skinId: true } })
      const ownedIds = new Set(ownedBefore.map(e => e.skinId))
      const alreadyOwned = await tx.ownedBundle.findUnique({ where: { accountId_bundleId: { accountId, bundleId } } })
      if (alreadyOwned || bundle.items.every(item => ownedIds.has(item.skinId))) {
        if (!alreadyOwned) await tx.ownedBundle.create({ data: { accountId, bundleId, source: 'LEGACY' } })
        return { alreadyOwned: true, replayed: false, paid: 0, balance: (await tx.wallet.findUniqueOrThrow({ where: { accountId } })).balance }
      }
      const payable = completionPriceFor(bundle.price, bundle.items, ownedIds, bundle.items.map(i => ({ skinId: i.skinId, weight: i.weight })))
      const charged = await tx.wallet.updateMany({ where: { accountId, balance: { gte: payable } }, data: { balance: { decrement: payable } } })
      if (!charged.count) throw new PublicError(409, 'INSUFFICIENT_COINS', `Bạn chưa đủ Vàng để mua bộ này. Còn thiếu ${payable - ((await tx.wallet.findUnique({ where: { accountId } }))?.balance ?? 0)} Vàng.`)
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId } })
      const purchase = await tx.bundlePurchase.create({
        data: {
          accountId, bundleId, bundleVersion: bundle.version, requestId, requestHash,
          listPrice: bundle.price, discount: bundle.price - payable, paidAmount: payable,
          alreadyOwnedCount: ownedIds.size,
          snapshot: { items: bundle.items.map(item => ({ skinId: item.skinId, slug: item.skin.slug, category: item.category, weight: item.weight })) } as Prisma.InputJsonValue
        }
      })
      for (const item of bundle.items) {
        if (!ownedIds.has(item.skinId)) await tx.ownedSkin.create({ data: { accountId, skinId: item.skinId, paid: 0 } })
      }
      await tx.ownedBundle.create({ data: { accountId, bundleId, source: 'PURCHASE' } })
      if (payable > 0) await tx.walletTransaction.create({
        data: {
          accountId, amount: -payable, balanceAfter: wallet.balance, kind: 'BUNDLE_PURCHASE',
          reason: 'Mua bộ skin: ' + bundle.name, idempotencyKey: `bundle:${purchase.id}`, bundlePurchaseId: purchase.id
        }
      })
      return { alreadyOwned: false, replayed: false, paid: payable, balance: wallet.balance, purchaseId: purchase.id }
    })
  }

  async saveBundle(actor: Account, body: unknown, id?: string) {
    requireAdmin(actor)
    const schema = z.strictObject({
      slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,59}$/).optional(),
      game: bundleGameSchema.optional(), name: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().max(1000).optional(),
      rarity: z.enum(['COMMON', 'RARE', 'EPIC', 'LEGENDARY']).optional(),
      price: z.number().int().min(0).max(1000000).optional(),
      active: z.boolean().optional(), previewImage: z.string().max(500).nullable().optional(),
      sortOrder: z.number().int().min(0).max(10000).optional(),
      itemSkinIds: z.array(z.string().uuid()).min(1).max(7).optional()
    })
    const data = schema.parse(body)
    return serialTransaction(this.db, async tx => {
      const resolveItems = async (game: string, skinIds: string[]) => {
        const skins = await tx.skinItem.findMany({ where: { id: { in: skinIds } } })
        if (skins.length !== new Set(skinIds).size) throw new PublicError(400, 'BUNDLE_ITEMS', 'Thành phần bộ không tồn tại.')
        const seen = new Set<string>()
        return skins.map(skin => {
          if (skinGameOf(skin) !== game) throw new PublicError(400, 'SKIN_GAME', 'Thành phần không thuộc game của bộ.')
          if (seen.has(skin.category)) throw new PublicError(400, 'BUNDLE_ITEMS', 'Mỗi vị trí chỉ có một thành phần trong bộ.')
          seen.add(skin.category)
          return { skinId: skin.id, category: skin.category, weight: 1 }
        })
      }
      if (id) {
        const before = await tx.skinBundle.findUnique({ where: { id } })
        if (!before) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy bộ skin.')
        const priceChanged = data.price !== undefined && data.price !== before.price
        const bundle = await tx.skinBundle.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}), ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.rarity !== undefined ? { rarity: data.rarity } : {}), ...(data.price !== undefined ? { price: data.price } : {}),
            ...(data.active !== undefined ? { active: data.active } : {}), ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
            ...(data.previewImage !== undefined ? { previewImage: data.previewImage } : {}),
            ...(priceChanged ? { version: { increment: 1 } } : {})
          }
        })
        if (data.itemSkinIds) {
          const items = await resolveItems(bundle.game, data.itemSkinIds)
          await tx.skinBundleItem.deleteMany({ where: { bundleId: id } })
          await tx.skinBundleItem.createMany({ data: items.map(item => ({ bundleId: id, ...item })) })
          await tx.skinItem.updateMany({ where: { id: { in: data.itemSkinIds } }, data: { sellIndividually: false } })
        }
        await tx.auditLog.create({ data: { actorId: actor.id, action: 'BUNDLE_UPDATE', targetId: id, details: { name: bundle.name, price: bundle.price, active: bundle.active, before: { price: before.price, active: before.active } } } })
        return bundle
      }
      if (!data.slug || !data.game || !data.name || data.price === undefined || !data.itemSkinIds)
        throw new PublicError(400, 'VALIDATION', 'Thiếu slug/game/tên/giá/thành phần cho bộ skin.')
      const items = await resolveItems(data.game, data.itemSkinIds)
      const bundle = await tx.skinBundle.create({
        data: {
          slug: data.slug, game: data.game, name: data.name, description: data.description ?? '', rarity: data.rarity ?? 'COMMON',
          price: data.price, active: data.active ?? true, previewImage: data.previewImage ?? null, sortOrder: data.sortOrder ?? 0,
          items: { create: items }
        }
      })
      await tx.skinItem.updateMany({ where: { id: { in: data.itemSkinIds } }, data: { sellIndividually: false } })
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'BUNDLE_CREATE', targetId: bundle.id, details: { slug: bundle.slug, game: bundle.game, price: bundle.price } } })
      return bundle
    })
  }

  async grantBundle(actor: Account, bundleId: string, body: unknown) {
    requireAdmin(actor)
    const { accountId } = z.strictObject({ accountId: z.string().uuid() }).parse(body)
    return serialTransaction(this.db, async tx => {
      const bundle = await tx.skinBundle.findUnique({ where: { id: bundleId }, include: { items: true } })
      if (!bundle) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy bộ skin.')
      const account = await tx.account.findUnique({ where: { id: accountId } })
      if (!account || account.isGuest) throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ tặng bộ cho tài khoản đã đăng ký.')
      await tx.ownedBundle.upsert({ where: { accountId_bundleId: { accountId, bundleId } }, create: { accountId, bundleId, source: 'GIFT' }, update: {} })
      for (const item of bundle.items) {
        await tx.ownedSkin.upsert({ where: { accountId_skinId: { accountId, skinId: item.skinId } }, create: { accountId, skinId: item.skinId, paid: 0 }, update: {} })
      }
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'BUNDLE_GRANT', targetId: bundleId, details: { accountId, source: 'GIFT' } } })
      return { granted: true }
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
      if (!account || account.isGuest) throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ cấp Vàng cho tài khoản đã đăng ký.')
      await tx.wallet.upsert({ where: { accountId }, create: { accountId }, update: {} })
      const changed = await tx.wallet.updateMany({ where: { accountId, balance: { gte: Math.max(0, -input.amount), lte: 2000000000 - Math.max(0, input.amount) } }, data: { balance: { increment: input.amount } } })
      if (!changed.count) throw new PublicError(409, 'INVALID_BALANCE', 'Số Vàng sau điều chỉnh không hợp lệ.')
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId } })
      await tx.walletTransaction.create({ data: { accountId, amount: input.amount, balanceAfter: wallet.balance, kind: 'ADMIN_ADJUSTMENT', reason: input.reason, idempotencyKey: key } })
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'WALLET_ADJUST', targetId: accountId, details: { amount: input.amount, reason: input.reason, balanceAfter: wallet.balance } } })
      return { balance: wallet.balance, replayed: false }
    })
  }
}
