import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createNotificationsService } from '../services/notifications.application.service.js'
export function createNotificationsController(
  context: HttpContext,
  service: ReturnType<typeof createNotificationsService>
) {
  return {
    getNotifications: context.endpoint(service.getNotifications),
    markAllRead: context.endpoint(service.markAllRead),
    patchNotificationsId: context.endpoint(service.patchNotificationsId)
  }
}
