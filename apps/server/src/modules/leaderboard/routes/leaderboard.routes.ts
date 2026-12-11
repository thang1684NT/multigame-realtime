import type { Router } from 'express'
import type { createLeaderboardController } from '../controllers/leaderboard.controller.js'
export function registerLeaderboardRoutes(
  router: Router,
  controller: ReturnType<typeof createLeaderboardController>
) {
  router.get('/leaderboards', controller.getLeaderboards)
  router.get('/seasons', controller.getSeasons)
}
