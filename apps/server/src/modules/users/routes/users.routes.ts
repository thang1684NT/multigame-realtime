import type { Router } from 'express'
import type { createUsersController } from '../controllers/users.controller.js'
export function registerUsersRoutes(
  router: Router,
  controller: ReturnType<typeof createUsersController>
) {
  router.get('/me', controller.getMe)
  router.get('/me/progress', controller.getProgress)
  router.patch('/me', controller.patchMe)
  router.post('/me/password', controller.postMePassword)
  router.get('/players', controller.getPlayers)
  router.get('/players/:id', controller.getPlayersId)
}
