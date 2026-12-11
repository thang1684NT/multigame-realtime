import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createFriendshipsService } from '../services/friendships.application.service.js'
export function createFriendshipsController(
  context: HttpContext,
  service: ReturnType<typeof createFriendshipsService>
) {
  return {
    getFriends: context.endpoint(service.getFriends, true, true),
    postFriends: context.endpoint(service.postFriends, true, true),
    patchFriendsId: context.endpoint(service.patchFriendsId, true, true)
  }
}
