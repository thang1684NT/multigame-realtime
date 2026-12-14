import type { RoomEntity } from '../entities/room.entity.js'
export type RoomResponseDto = Omit<RoomEntity, 'ownerId'>
