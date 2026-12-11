import type { Router } from 'express'
import type { createFriendshipsController } from '../controllers/friendships.controller.js'
export function registerFriendshipsRoutes(
  router: Router,
  controller: ReturnType<typeof createFriendshipsController>
) {
  router.get('/friends', controller.getFriends)
  router.post('/friends', controller.postFriends)
  router.patch('/friends/:id', controller.patchFriendsId)
}
