import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createAdminController } from './controllers/admin.controller.js'
import { AdminHttpRepository } from './repositories/admin.http.repository.js'
import { registerAdminRoutes } from './routes/admin.routes.js'
import { createAdminService } from './services/admin.application.service.js'
import { registerAdminManagement } from './routes/admin-management.routes.js'
export function registerAdminModule(context: HttpContext) {
  registerAdminManagement(context)
  registerAdminRoutes(
    context.router,
    createAdminController(
      context,
      createAdminService(context, new AdminHttpRepository(context.prisma))
    )
  )
}
