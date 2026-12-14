import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createLeaderboardService } from '../services/leaderboard.application.service.js'
export function createLeaderboardController(
  context: HttpContext,
  service: ReturnType<typeof createLeaderboardService>
) {
  return {
    getLeaderboards: context.endpoint(service.getLeaderboards, false),
    getSeasons: context.endpoint(service.getSeasons, false)
  }
}
