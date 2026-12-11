import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createUsersController } from './controllers/users.controller.js'
import { UsersHttpRepository } from './repositories/users.http.repository.js'
import { registerUsersRoutes } from './routes/users.routes.js'
import { createUsersService } from './services/users.application.service.js'
export function registerUsersModule(context: HttpContext) {
  registerUsersRoutes(
    context.router,
    createUsersController(
      context,
      createUsersService(context, new UsersHttpRepository(context.prisma))
    )
  )
}
