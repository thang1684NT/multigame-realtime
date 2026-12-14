import { platformApi } from '../../../services/api'
export type FriendshipAction = 'ACCEPT' | 'DECLINE' | 'REMOVE' | 'BLOCK'
export const friendshipService = {
  request: (targetId: string) => platformApi('/friends', { targetId }, 'POST'),
  respond: (id: string, action: FriendshipAction) =>
    platformApi('/friends/' + id, { action }, 'PATCH'),
  // A pending request from either side is deleted with REMOVE, which lets the sender
  // take back an invitation and the recipient clear it from their inbox.
  cancelRequest: (id: string) => platformApi('/friends/' + id, { action: 'REMOVE' }, 'PATCH')
}
