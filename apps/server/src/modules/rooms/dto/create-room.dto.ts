import type { z } from 'zod'
import type { roomSchema } from '../validators/room.schema.js'
export type CreateRoomDto = z.infer<typeof roomSchema>
