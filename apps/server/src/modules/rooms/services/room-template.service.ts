import { PublicError } from '../../../shared/errors/public.error.js'
import { ROOM_MESSAGES } from '../constants/room.constants.js'
import type { CreateRoomDto } from '../dto/create-room.dto.js'
import { RoomNotFoundException, RoomOwnershipException } from '../exceptions/room.exceptions.js'
import { toRoomResponse } from '../mappers/room.mapper.js'
import type { RoomRepositoryInterface } from '../repositories/room.repository.interface.js'
import type { RoomTemplateServiceInterface } from './room.service.interface.js'
export class RoomTemplateService implements RoomTemplateServiceInterface {
  constructor(private readonly repository: RoomRepositoryInterface) {}
  async list() {
    return (await this.repository.list()).map(toRoomResponse)
  }
  async get(id: string) {
    const room = await this.repository.find(id)
    if (!room) throw new RoomNotFoundException()
    return toRoomResponse(room)
  }
  async create(owner: string | null, input: CreateRoomDto) {
    if (!owner) throw new PublicError(400, 'INVALID_SESSION', ROOM_MESSAGES.invalidCaller)
    return toRoomResponse(await this.repository.create(owner, input))
  }
  private async owned(id: string, owner: string | null, removing = false) {
    const room = await this.repository.find(id)
    if (!room) throw new RoomNotFoundException()
    if (!owner || room.ownerId !== owner) throw new RoomOwnershipException(removing)
    return owner
  }
  async update(id: string, owner: string | null, input: CreateRoomDto) {
    const actor = await this.owned(id, owner)
    if (!(await this.repository.updateOwned(id, actor, input))) throw new RoomNotFoundException()
    return this.get(id)
  }
  async remove(id: string, owner: string | null) {
    const actor = await this.owned(id, owner, true)
    if (!(await this.repository.deleteOwned(id, actor))) throw new RoomNotFoundException()
  }
}
