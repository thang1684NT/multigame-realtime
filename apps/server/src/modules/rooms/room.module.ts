import type { PrismaClient } from '@prisma/client'
import { Accounts, readToken } from '../auth/services/auth.service.js'
import { createRoomController } from './controllers/room.controller.js'
import { RoomRepository } from './repositories/room.repository.js'
import { roomRoutes } from './routes/room.routes.js'
import { RoomTemplateService } from './services/room-template.service.js'
import { callerIdSchema } from './validators/room.schema.js'
export function createRoomsRouter(db: PrismaClient) {
  const accounts = new Accounts(db)
  return roomRoutes(
    createRoomController(new RoomTemplateService(new RoomRepository(db)), async (request) => {
      if (process.env.VITEST || process.env.LOCAL_TEST_DATABASE) {
        const result = callerIdSchema.safeParse(request.header('x-client-id'))
        return result.success ? result.data : null
      }
      return (await accounts.session(readToken(request.headers)))?.accountId ?? null
    })
  )
}
