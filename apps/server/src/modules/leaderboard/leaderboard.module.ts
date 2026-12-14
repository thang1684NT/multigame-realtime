import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createLeaderboardController } from './controllers/leaderboard.controller.js'
import { LeaderboardHttpRepository } from './repositories/leaderboard.http.repository.js'
import { registerLeaderboardRoutes } from './routes/leaderboard.routes.js'
import { createLeaderboardService } from './services/leaderboard.application.service.js'
export function registerLeaderboardModule(context: HttpContext) {
  registerLeaderboardRoutes(
    context.router,
    createLeaderboardController(
      context,
      createLeaderboardService(context, new LeaderboardHttpRepository(context.prisma))
    )
  )
}
