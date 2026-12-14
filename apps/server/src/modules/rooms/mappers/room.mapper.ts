import type { RoomResponseDto } from '../dto/room-response.dto.js'
import type { RoomEntity } from '../entities/room.entity.js'
export function toRoomResponse(room: RoomEntity): RoomResponseDto {
  return {
    id: room.id,
    name: room.name,
    game: room.game,
    visibility: room.visibility,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt
  }
}
