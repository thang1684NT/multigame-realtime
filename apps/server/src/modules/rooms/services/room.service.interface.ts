import type { CreateRoomDto } from '../dto/create-room.dto.js'
import type { RoomResponseDto } from '../dto/room-response.dto.js'
export interface RoomTemplateServiceInterface {
  list(): Promise<RoomResponseDto[]>
  get(id: string): Promise<RoomResponseDto>
  create(owner: string | null, input: CreateRoomDto): Promise<RoomResponseDto>
  update(id: string, owner: string | null, input: CreateRoomDto): Promise<RoomResponseDto>
  remove(id: string, owner: string | null): Promise<void>
}
