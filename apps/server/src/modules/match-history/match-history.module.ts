import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createMatchHistoryController } from './controllers/match-history.controller.js'
import { MatchHistoryHttpRepository } from './repositories/match-history.http.repository.js'
import { registerMatchHistoryRoutes } from './routes/match-history.routes.js'
import { createMatchHistoryService } from './services/match-history.application.service.js'
export function registerMatchHistoryModule(context: HttpContext) {
  registerMatchHistoryRoutes(
    context.router,
    createMatchHistoryController(
      context,
      createMatchHistoryService(context, new MatchHistoryHttpRepository(context.prisma))
    )
  )
}
