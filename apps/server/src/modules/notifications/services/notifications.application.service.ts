import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { NotificationsHttpRepository } from '../repositories/notifications.http.repository.js'

const empty = z.strictObject({})
const filter = z.strictObject({ unread: z.enum(['true', 'false']).optional() })
const notificationParams = z.strictObject({ id: uuid })
const achievements = new Map([
  ['FIRST_MATCH', 'Trận đầu tiên'],
  ['FIRST_WIN', 'Chiến thắng đầu tiên'],
  ['FIVE_WINS', '5 chiến thắng'],
  ['WIN_STREAK', 'Chuỗi 3 chiến thắng'],
  ['CHECKMATE', 'Chiếu hết'],
  ['ARTIST', 'Họa sĩ'],
  ['FAST_GUESSER', 'Đoán nhanh'],
  ['PERFECT_CARO', 'Caro hoàn hảo'],
  ['THREE_GAMES', 'Chơi đủ 3 game']
])

export function createNotificationsService(
  context: ApplicationContext,
  repository: NotificationsHttpRepository
) {
  return {
    getNotifications: (async (req, _res, ctx) => {
      const { unread } = filter.parse(req.query)
      const rows = await repository.notification_findMany({
        where: { accountId: ctx.account.id, ...(unread === 'true' && { readAt: null }) },
        select: { id: true, text: true, payload: true, createdAt: true, readAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50
      })
      // Match results store achievement keys in the message, including historical rows.
      return rows.map((item) => {
        const key = /^Thành tích mới: ([A-Z_]+)$/.exec(item.text)?.[1]
        const label = key && achievements.get(key)
        if (!label) return item
        return {
          ...item,
          text: `Thành tích mới: ${label}`,
          payload: { kind: 'ACHIEVEMENT', key }
        }
      })
    }) satisfies ServiceOperation,
    markAllRead: (async (req, _res, ctx) => {
      empty.parse(req.query)
      empty.parse(req.body)
      const { count } = await repository.notification_updateMany({
        where: { accountId: ctx.account.id, readAt: null },
        data: { readAt: new Date() }
      })
      return { ok: true, count }
    }) satisfies ServiceOperation,
    patchNotificationsId: (async (req, _res, ctx) => {
      const { id } = notificationParams.parse(req.params)
      empty.parse(req.query)
      empty.optional().parse(req.body)
      await repository.notification_updateMany({
        where: { id, accountId: ctx.account.id, readAt: null },
        data: { readAt: new Date() }
      })
      return { ok: true }
    }) satisfies ServiceOperation
  }
}
