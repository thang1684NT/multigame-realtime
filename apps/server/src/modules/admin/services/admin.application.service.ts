import { Game, type Prisma } from '@prisma/client'
import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { accountEvents } from '../../auth/services/auth.service.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { AdminHttpRepository } from '../repositories/admin.http.repository.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
export function createAdminService(context: ApplicationContext, repository: AdminHttpRepository) {
  const { store } = context
  const writeConfig = (actorId: string, key: string, value: Prisma.InputJsonValue, action: string) => serialTransaction(context.prisma, async tx => {
    const before = await tx.platformConfig.findUnique({ where: { key } })
    await tx.platformConfig.upsert({ where: { key }, create: { key, value }, update: { value } })
    await tx.auditLog.create({ data: { actorId, action, details: { key, before: before?.value ?? null, after: value } } })
  })
  return {
    postReports: (async (req, res, ctx) => {
      const input = z
        .strictObject({
          targetId: uuid.optional(),
          roomCode: z
            .string()
            .regex(/^[A-Z2-9]{6}$/)
            .optional(),
          messageId: uuid.optional(),
          reason: z.string().trim().min(5).max(1000)
        })
        .parse(req.body)
      if (
        input.targetId &&
        !(await repository.account_findUnique({ where: { id: input.targetId } }))
      )
        throw new z.ZodError([
          { code: 'custom', path: ['targetId'], message: 'Không tìm thấy người chơi.' }
        ])
      if (input.messageId) {
        const room = input.roomCode ? store?.getRoom(input.roomCode) : undefined
        if (
          !room ||
          ![...room.players, ...(room.spectators ?? [])].some(
            (player) => player.accountId === ctx.account.id
          )
        ) {
          res.status(403)
          return { error: 'Bạn không có quyền trong phòng này.' }
        }
        const message = await repository.chatMessage_findFirst({
          where: { id: input.messageId, roomId: room.id }
        })
        if (!message)
          throw new z.ZodError([
            { code: 'custom', path: ['messageId'], message: 'Không tìm thấy tin nhắn.' }
          ])
        const sender = await repository.account_findUnique({
          where: { id: message.senderSocketId }
        })
        if (sender) input.targetId = sender.id
      }
      return repository.report_create({ data: { ...input, reporterId: ctx.account.id } })
    }) satisfies ServiceOperation,
    getAdminOverview: (async (_req, _res, ctx) => ({
      accounts: await repository.account_count({}),
      matches: await repository.matchRecord_count({}),
      reports: await repository.report_findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      audit: await repository.auditLog_findMany({ where: ctx.account.role === 'ADMIN' ? {} : { actorId: ctx.account.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
      config: ctx.account.role === 'ADMIN' ? await repository.platformConfig_findMany({ where: { OR: [{ key: 'enabledGames' }, { key: 'chatBlockedWords' }, { key: { startsWith: 'words:' } }] } }) : []
    })) satisfies ServiceOperation,
    patchAdminReportsId: (async (req, _res, ctx) => {
      const input = z
        .strictObject({
          status: z.enum(['REVIEWED', 'ACTIONED', 'DISMISSED']),
          resolution: z.string().trim().min(3).max(500)
        })
        .parse(req.body)
      const report = await repository.report_update({
        where: { id: uuid.parse(req.params.id) },
        data: { ...input, reviewerId: ctx.account.id }
      })
      await repository.auditLog_create({
        data: {
          actorId: ctx.account.id,
          action: 'REPORT_REVIEW',
          targetId: report.id,
          details: input
        }
      })
      return report
    }) satisfies ServiceOperation,
    postAdminMessagesIdHide: (async (req, res, ctx) => {
      const message = await repository.chatMessage_findUnique({
        where: { id: uuid.parse(req.params.id) }
      })
      if (!message) {
        res.status(404)
        return { error: 'Không tìm thấy tin nhắn.' }
      }
      const changed = await context.prisma.$transaction(async tx => {
        const changed = await tx.chatMessage.updateMany({ where: { id: message.id, deletedAt: null }, data: { deletedAt: new Date() } })
        if (changed.count) await tx.auditLog.create({ data: { actorId: ctx.account.id, action: 'HIDE_CHAT', targetId: message.id } })
        return changed.count
      })
      if (changed) accountEvents.emit('chat-hidden', { id: message.id, roomId: message.roomId })
      return { ok: true }
    }) satisfies ServiceOperation,
    postAdminBan: (async (req, res, ctx) => {
      const input = z
        .strictObject({
          targetId: uuid,
          days: z.number().int().min(0).max(365),
          reason: z.string().trim().min(3).max(500)
        })
        .parse(req.body)
      const target = await repository.account_findUnique({ where: { id: input.targetId } })
      if (!target || target.role !== 'PLAYER' || target.id === ctx.account.id) {
        res.status(403)
        return { error: 'Không thể áp dụng thao tác này.' }
      }
      await repository.account_update({
        where: { id: target.id },
        data: { bannedUntil: input.days ? new Date(Date.now() + input.days * 86400000) : null }
      })
      await repository.session_deleteMany({ where: { accountId: target.id } })
      accountEvents.emit('revoked', { accountId: target.id })
      await repository.auditLog_create({
        data: {
          actorId: ctx.account.id,
          action: input.days ? 'BAN' : 'UNBAN',
          targetId: target.id,
          details: input
        }
      })
      return { ok: true }
    }) satisfies ServiceOperation,
    postAdminSeasons: (async (req, res, ctx) => {
      if (ctx.account.role !== 'ADMIN') {
        res.status(403)
        return { error: 'Chỉ admin được tạo mùa.' }
      }
      const input = z
        .strictObject({
          name: z.string().trim().min(3).max(80),
          startsAt: z.iso.datetime(),
          endsAt: z.iso.datetime()
        })
        .parse(req.body)
      if (input.endsAt <= input.startsAt) {
        res.status(400)
        return { error: 'Thời gian mùa không hợp lệ.' }
      }
      const overlaps = await repository.season_count({
        where: {
          startsAt: { lt: new Date(input.endsAt) },
          endsAt: { gt: new Date(input.startsAt) }
        }
      })
      if (overlaps) {
        res.status(409)
        return { error: 'Mùa đang trùng thời gian.' }
      }
      return repository.season_create({
        data: {
          name: input.name,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt)
        }
      })
    }) satisfies ServiceOperation,
    patchAdminCatalog: (async (req, res, ctx) => {
      if (ctx.account.role !== 'ADMIN') {
        res.status(403)
        return { error: 'Chỉ admin được thay đổi game.' }
      }
      const games = z
        .strictObject({ games: z.array(z.enum(Game)).min(1).max(Object.values(Game).length) })
        .parse(req.body).games
      await writeConfig(ctx.account.id, 'enabledGames', games, 'GAME_CATALOG_UPDATE')
      return { ok: true }
    }) satisfies ServiceOperation,
    postAdminWords: (async (req, res, ctx) => {
      if (ctx.account.role !== 'ADMIN') {
        res.status(403)
        return { error: 'Chỉ admin được quản lý bộ từ.' }
      }
      const input = z
        .strictObject({
          key: z.string().regex(/^[a-z0-9_]{3,40}$/),
          words: z.array(z.string().trim().min(2).max(60)).min(20).max(500)
        })
        .parse(req.body)
      const normalized = input.words.map((word) =>
        word
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
      )
      if (new Set(normalized).size !== normalized.length) {
        res.status(400)
        return { error: 'Bộ từ bị trùng sau khi bỏ dấu.' }
      }
      await writeConfig(ctx.account.id, 'words:' + input.key, input.words, 'WORD_PACK_UPDATE')
      return { ok: true }
    }) satisfies ServiceOperation,
    postAdminChatFilter: (async (req, res, ctx) => {
      if (ctx.account.role !== 'ADMIN') { res.status(403); return { error: 'Chỉ quản trị viên được đổi bộ lọc.' } }
      const words = z
        .strictObject({ words: z.array(z.string().trim().min(2).max(40)).max(200) })
        .parse(req.body).words
      await writeConfig(ctx.account.id, 'chatBlockedWords', words, 'CHAT_FILTER_UPDATE')
      return { ok: true }
    }) satisfies ServiceOperation
  }
}
