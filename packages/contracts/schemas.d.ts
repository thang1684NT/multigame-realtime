import { z } from 'zod'
import type { RoomInput, UnoAction } from './types.js'
export const protocolVersion: 1
export const gameKeySchema: z.ZodEnum<{ CARO: 'CARO'; CHESS: 'CHESS'; PICTIONARY: 'PICTIONARY'; XIANGQI: 'XIANGQI'; UNO: 'UNO'; MEONO: 'MEONO' }>
export const unoActionSchema: z.ZodType<UnoAction>
export const roomInputSchema: z.ZodType<RoomInput>
export const caroActionSchema: z.ZodType<{ row: number; col: number }>
export const xiangqiActionSchema: z.ZodType<{ from: string; to: string }>
export const chessActionSchema: z.ZodType<{
  from: string
  to: string
  promotion?: 'q' | 'r' | 'b' | 'n'
}>
