import { platformApi } from '../../../services/api'
export const friendshipService = {
  request: (targetId: string) => platformApi('/friends', { targetId }),
  respond: (id: string, action: 'ACCEPT' | 'DECLINE' | 'REMOVE' | 'BLOCK') =>
    platformApi('/friends/' + id, { action }, 'PATCH')
}
