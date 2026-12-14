import type { Router } from 'express'
import type { createMatchHistoryController } from '../controllers/match-history.controller.js'
export function registerMatchHistoryRoutes(
  router: Router,
  controller: ReturnType<typeof createMatchHistoryController>
) {
  router.get('/matches', controller.getMatches)
  router.get('/matches/:id', controller.getMatchesId)
}
