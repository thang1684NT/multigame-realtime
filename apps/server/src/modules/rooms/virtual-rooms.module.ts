import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'
import { z } from 'zod'
import { virtualService } from './services/virtual-rooms.service.js'
import { getVirtualProfileStats } from './services/virtual-profile-stats.service.js'
import { configSchema, roomRef, roomSchema } from './services/virtual-config.js'

const empty = z.strictObject({})
const create = roomSchema.extend({ count: z.number().int().min(1).max(10).default(1) })
const edit = roomSchema.extend({ id: roomRef.shape.id })
const retire = z.strictObject({ rooms: z.array(roomRef).min(1).max(80).refine(refs => new Set(refs.map(r => r.code)).size === refs.length) })

export function registerVirtualRoomsModule(context: HttpContext) {
  const { router, endpoint, store } = context
  const path = '/admin/virtual-rooms'
  router.get(path, endpoint(async (req, _res, ctx) => {
    requireAdmin(ctx.account)
    empty.parse(req.query)
    return virtualService(store).dashboard()
  }, true, true, true))
  router.get(`${path}/profile-stats`, endpoint(async (req, _res, { account }) => {
    requireAdmin(account)
    empty.parse(req.query)
    return getVirtualProfileStats(context.prisma)
  }, true, true, true))
  router.put(`${path}/config`, endpoint(async (req, _res, { account }) => {
    requireAdmin(account)
    empty.parse(req.query)
    await virtualService(store).save(account.id, configSchema.parse(req.body))
    return { ok: true }
  }, true, true, true))
  router.post(path, endpoint(async (req, _res, { account }) => {
    requireAdmin(account)
    empty.parse(req.query)
    const { count, ...input } = create.parse(req.body)
    await virtualService(store).create(account.id, input, count)
    return { ok: true }
  }, true, true, true))
  router.patch(`${path}/:code`, endpoint(async (req, _res, { account }) => {
    requireAdmin(account)
    empty.parse(req.query)
    const { id, ...input } = edit.parse(req.body)
    await virtualService(store).edit(account.id, roomRef.parse({ ...req.params, id }), input)
    return { ok: true }
  }, true, true, true))
  router.post(`${path}/retire`, endpoint(async (req, _res, { account }) => {
    requireAdmin(account)
    empty.parse(req.query)
    await virtualService(store).retire(account.id, retire.parse(req.body).rooms)
    return { ok: true }
  }, true, true, true))
}
