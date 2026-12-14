import { requireStepUp } from '../admin/services/admin-step-up.js'
import { z } from 'zod'
import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { CosmeticsService, requireAdmin } from './cosmetics.service.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { uploadSkinAsset } from './cosmetics.assets.js'
import { readImage, uploadImage } from '../media/media.service.js'
import { DEFAULT_AVATARS, defaultAvatarPath } from '../media/default-avatars.js'
import { publicAccount } from '../auth/services/auth.service.js'

export function registerCosmeticsModule(context: HttpContext) {
  const { router, endpoint } = context, service = new CosmeticsService(context.prisma)
  router.get('/cosmetics/catalog', endpoint(async req => service.catalog(req.query), false))
  router.get('/cosmetics/inventory', endpoint(async (req, _res, ctx) => service.inventory(ctx.account.id, typeof req.query.game === 'string' ? req.query.game : undefined), true, true))
  router.get('/cosmetics/wallet', endpoint(async (req, _res, ctx) => service.ledger(ctx.account.id, req.query), true, true))
  router.get('/cosmetics/bundles', endpoint(async (req, _res, ctx) => {
    const game = typeof req.query.game === 'string' ? req.query.game : undefined
    const accountId = ctx.account && !ctx.account.isGuest ? ctx.account.id : undefined
    return { bundles: await service.listBundles(game, accountId) }
  }, false))
  router.get('/cosmetics/bundles/:id', endpoint(async (req, _res, ctx) => {
    const id = z.string().uuid().parse(req.params.id)
    const accountId = ctx.account && !ctx.account.isGuest ? ctx.account.id : undefined
    const bundles = await service.listBundles(undefined, accountId)
    const bundle = bundles.find(entry => entry.id === id)
    if (!bundle) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy bộ skin.')
    return bundle
  }, false))
  router.post('/cosmetics/bundles/:id/quote', endpoint(async (req, _res, ctx) => service.quoteBundle(ctx.account.id, z.string().uuid().parse(req.params.id)), true))
  router.post('/cosmetics/bundles/:id/purchase', endpoint(async (req, _res, ctx) => service.purchaseBundle(ctx.account.id, z.string().uuid().parse(req.params.id), req.body), true, true))
  router.post('/cosmetics/bundles/:id/equip', endpoint(async (req, _res, ctx) => service.equipBundle(ctx.account.id, z.string().uuid().parse(req.params.id)), true, true))
  router.get('/cosmetics/appearance/:id', endpoint(async (req, _res, ctx) => {
    const id = z.string().uuid().parse(req.params.id)
    const { game } = z.strictObject({ game: z.enum(['CHESS', 'XIANGQI']).optional() }).parse(req.query)
    const [equipped, user] = await Promise.all([id === ctx.account.id ? service.appearance(id, game) : Promise.resolve({}), context.prisma.account.findUnique({ where: { id }, select: { avatarUrl: true, username: true } })])
    return { equipped, avatarPath: user?.avatarUrl ?? null, username: user?.username ?? null }
  }, true))
  router.post('/cosmetics/purchase', endpoint(async (req, _res, ctx) => service.purchase(ctx.account.id, req.body), true, true))
  router.put('/cosmetics/equipped', endpoint(async (req, _res, ctx) => service.equip(ctx.account.id, req.body), true, true))
  router.put('/cosmetics/loadout', endpoint(async (req, _res, ctx) => service.equipLoadout(ctx.account.id, req.body), true, true))
  router.post('/me/avatar', endpoint(async (req, _res, ctx) => {
    const { buffer, contentType } = readImage(req.body, 2 * 1024 * 1024)
    const asset = await uploadImage(buffer, contentType, 'avatars', ctx.account.id)
    const account = await context.prisma.account.update({ where: { id: ctx.account.id }, data: { avatarUrl: asset.path } })
    return publicAccount(account)
  }, true, true))
  router.get('/avatars/defaults', endpoint(async () => DEFAULT_AVATARS.map(avatar => ({ id: avatar.id, label: avatar.label, path: defaultAvatarPath(avatar) })), false))
  router.post('/me/avatar/default', endpoint(async (req, _res, ctx) => {
    const { index } = z.strictObject({ index: z.number().int().min(0).max(DEFAULT_AVATARS.length - 1) }).parse(req.body)
    const account = await context.prisma.account.update({ where: { id: ctx.account.id }, data: { avatarUrl: defaultAvatarPath(DEFAULT_AVATARS[index]) } })
    return publicAccount(account)
  }, true, true))
  router.get('/admin/skins', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return service.catalog(req.query, true) }, true, true, true))
  router.post('/admin/skins', endpoint(async (req, _res, ctx) => service.saveSkin(ctx.account, req.body), true, true, true))
  router.patch('/admin/skins/:id', endpoint(async (req, _res, ctx) => service.saveSkin(ctx.account, req.body, z.string().uuid().parse(req.params.id)), true, true, true))
  router.post('/admin/users/:id/coins', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); await requireStepUp(ctx); return service.adjustCoins(ctx.account, z.string().uuid().parse(req.params.id), req.body) }, true, true, true))
  router.get('/admin/users/:id/wallet', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return service.ledger(z.string().uuid().parse(req.params.id), req.query) }, true, true, true))
  router.get('/admin/bundles', endpoint(async (req, _res, ctx) => { requireAdmin(ctx.account); return { bundles: await service.listBundles(typeof req.query.game === 'string' ? req.query.game : undefined, undefined, true) } }, true, true, true))
  router.post('/admin/bundles', endpoint(async (req, _res, ctx) => service.saveBundle(ctx.account, req.body), true, true, true))
  router.patch('/admin/bundles/:id', endpoint(async (req, _res, ctx) => service.saveBundle(ctx.account, req.body, z.string().uuid().parse(req.params.id)), true, true, true))
  router.post('/admin/bundles/:id/grant', endpoint(async (req, _res, ctx) => service.grantBundle(ctx.account, z.string().uuid().parse(req.params.id), req.body), true, true, true))
  router.post('/admin/skin-assets', endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    const asset = await uploadSkinAsset(req.body)
    await context.prisma.auditLog.create({ data: { actorId: ctx.account.id, action: 'SKIN_ASSET_UPLOAD', details: asset } })
    return asset
  }, true, true, true))
}
