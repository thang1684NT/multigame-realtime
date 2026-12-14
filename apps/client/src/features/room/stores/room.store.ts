import type { ActiveRoom } from '@multigame/contracts'
export type RoomSlice = { room: ActiveRoom | null }
export const createRoomSlice = (): RoomSlice => ({ room: null })
