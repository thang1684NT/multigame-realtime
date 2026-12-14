import { z } from 'zod'
export const settingsSchema = z.strictObject({
  allowUndo: z.boolean().optional(),
  wordSetKey: z.string().max(80).optional(),
  roundSeconds: z.number().int().min(30).max(180).optional(),
  pictionaryLaps: z.number().int().min(1).max(3).optional(),
  pictionaryLevel: z.enum(['easy', 'medium', 'hard']).optional(),
  locked: z.boolean().optional(),
  allowSpectators: z.boolean().optional(),
  readyRequired: z.boolean().optional(),
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(300)]).optional(),
  timeSeconds: z.union([z.literal(-1), z.number().int().min(30).max(5400)]).optional(),
  increment: z.number().int().min(0).max(60).optional(),
  mode: z.enum(['CASUAL', 'RANKED']).optional(),
  chessPool: z.enum(['BLITZ', 'RAPID', 'LONG']).optional(),
  xiangqiVariant: z.enum(['OPEN', 'HIDDEN']).optional(),
  xuStake: z.number().int().min(200).max(20000).optional(),
  botPractice: z.boolean().optional()
})
export const codeSchema = z.strictObject({ code: z.string().regex(/^[A-Z2-9]{6}$/) })
