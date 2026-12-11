import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createFriendshipsController } from './controllers/friendships.controller.js'
import { FriendshipsHttpRepository } from './repositories/friendships.http.repository.js'
import { registerFriendshipsRoutes } from './routes/friendships.routes.js'
import { createFriendshipsService } from './services/friendships.application.service.js'
export function registerFriendshipsModule(context: HttpContext) {
  registerFriendshipsRoutes(
    context.router,
    createFriendshipsController(
      context,
      createFriendshipsService(context, new FriendshipsHttpRepository(context.prisma))
    )
  )
}
