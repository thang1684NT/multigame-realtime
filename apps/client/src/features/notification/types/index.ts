export type Notification = {
  id: string
  text: string
  readAt: string | null
  createdAt: string
  payload: { kind?: string; roomCode?: string; inviteId?: string; friendshipId?: string }
}
