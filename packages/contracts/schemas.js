import { z } from 'zod'
export const protocolVersion = 1
export const gameKeySchema = z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI'])
export const roomInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên phòng.').max(80, 'Tên phòng tối đa 80 ký tự.'),
  game: gameKeySchema,
  visibility: z.enum(['PUBLIC', 'PRIVATE'])
})
export const caroActionSchema = z.strictObject({
  row: z.number().int().min(0).max(14),
  col: z.number().int().min(0).max(14)
})
export const chessActionSchema = z.strictObject({
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
  promotion: z.enum(['q', 'r', 'b', 'n']).optional()
})
export const xiangqiActionSchema = z.strictObject({
  from: z.string().regex(/^[a-i][0-9]$/),
  to: z.string().regex(/^[a-i][0-9]$/)
})
