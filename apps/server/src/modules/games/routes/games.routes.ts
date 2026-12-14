import type { Router } from 'express'
import type { createGamesController } from '../controllers/games.controller.js'
export function registerGamesRoutes(
  router: Router,
  controller: ReturnType<typeof createGamesController>
) {
  router.get('/catalog', controller.getCatalog)
}
