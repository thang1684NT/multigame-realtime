import type { Router } from 'express'
import type { createRoomsController } from '../controllers/rooms.controller.js'
export function registerRoomsRoutes(
  router: Router,
  controller: ReturnType<typeof createRoomsController>
) {
  router.get('/room-invites', controller.getRoomInvites)
  router.get('/parties/mine', controller.getPartiesMine)
  router.post('/parties', controller.postParties)
  router.post('/parties/:code/join', controller.postPartiesCodeJoin)
  router.delete('/parties/:code', controller.deletePartiesCode)
}
