import { Router } from 'express'
import type { createRoomController } from '../controllers/room.controller.js'
export function roomRoutes(controller: ReturnType<typeof createRoomController>) {
  const router = Router()
  router.get('/', controller.list)
  router.get('/:id', controller.get)
  router.post('/', controller.create)
  router.put('/:id', controller.update)
  router.delete('/:id', controller.remove)
  return router
}
