import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createNotificationsController } from './controllers/notifications.controller.js'
import { NotificationsHttpRepository } from './repositories/notifications.http.repository.js'
import { registerNotificationsRoutes } from './routes/notifications.routes.js'
import { createNotificationsService } from './services/notifications.application.service.js'
export function registerNotificationsModule(context: HttpContext) {
  registerNotificationsRoutes(
    context.router,
    createNotificationsController(
      context,
      createNotificationsService(context, new NotificationsHttpRepository(context.prisma))
    )
  )
}
