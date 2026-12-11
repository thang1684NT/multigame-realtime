import { roomInputSchema } from '@multigame/contracts/schemas'
import { z } from 'zod'
export const roomSchema = roomInputSchema
export const roomIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/, 'Mã phòng không hợp lệ.')
export const callerIdSchema = z.string().trim().uuid('Thiếu mã định danh phiên hợp lệ.')
