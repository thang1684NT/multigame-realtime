import type { PrismaClient } from '@prisma/client'
import type { CreateRoomDto } from '../dto/create-room.dto.js'
import type { RoomRepositoryInterface } from './room.repository.interface.js'
export class RoomRepository implements RoomRepositoryInterface {
  constructor(private readonly db: PrismaClient) {}
  list() {
    return this.db.room.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
  }
  find(id: string) {
    return this.db.room.findUnique({ where: { id } })
  }
  create(ownerId: string, input: CreateRoomDto) {
    return this.db.room.create({ data: { ...input, ownerId } })
  }
  async updateOwned(id: string, ownerId: string, input: CreateRoomDto) {
    return (await this.db.room.updateMany({ where: { id, ownerId }, data: input })).count
  }
  async deleteOwned(id: string, ownerId: string) {
    return (await this.db.room.deleteMany({ where: { id, ownerId } })).count
  }
}
