import type { CreateRoomDto } from '../dto/create-room.dto.js'
import type { RoomEntity } from '../entities/room.entity.js'
export interface RoomRepositoryInterface {
  list(): Promise<RoomEntity[]>
  find(id: string): Promise<RoomEntity | null>
  create(ownerId: string, input: CreateRoomDto): Promise<RoomEntity>
  updateOwned(id: string, ownerId: string, input: CreateRoomDto): Promise<number>
  deleteOwned(id: string, ownerId: string): Promise<number>
}
