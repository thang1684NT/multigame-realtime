import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createGamesController } from './controllers/games.controller.js'
import { GamesHttpRepository } from './repositories/games.http.repository.js'
import { registerGamesRoutes } from './routes/games.routes.js'
import { createGamesService } from './services/games.application.service.js'
export function registerGamesModule(context: HttpContext) {
  registerGamesRoutes(
    context.router,
    createGamesController(
      context,
      createGamesService(context, new GamesHttpRepository(context.prisma))
    )
  )
}
