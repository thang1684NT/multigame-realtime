import type { Player } from '../../../services/api'
export type Friend = {
  id: string
  requesterId: string
  status: 'PENDING' | 'ACCEPTED' | 'BLOCKED'
  player: Player | null
}
export type RoomInvitation = {
  id: string
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED'
  expiresAt: string
  sender: Player
  room: { code: string; name: string; game: 'CARO' | 'CHESS' | 'PICTIONARY' }
  available: boolean
  locked: boolean
  hasPassword: boolean
}
