import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { NotificationsHttpRepository } from '../repositories/notifications.http.repository.js'
export function createNotificationsService(
  context: ApplicationContext,
  repository: NotificationsHttpRepository
) {
  return {
    getNotifications: (async (_req, _res, ctx) =>
      repository.notification_findMany({
        where: { accountId: ctx.account.id },
        orderBy: { createdAt: 'desc' },
        take: 50
      })) satisfies ServiceOperation,
    patchNotificationsId: (async (req, _res, ctx) => {
      await repository.notification_updateMany({
        where: { id: uuid.parse(req.params.id), accountId: ctx.account.id },
        data: { readAt: new Date() }
      })
      return { ok: true }
    }) satisfies ServiceOperation
  }
}
