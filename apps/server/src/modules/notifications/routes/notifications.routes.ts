import type { Router } from 'express'
import type { createNotificationsController } from '../controllers/notifications.controller.js'
export function registerNotificationsRoutes(
  router: Router,
  controller: ReturnType<typeof createNotificationsController>
) {
  router.get('/notifications', controller.getNotifications)
  router.patch('/notifications/read-all', controller.markAllRead)
  router.patch('/notifications/:id', controller.patchNotificationsId)
}
