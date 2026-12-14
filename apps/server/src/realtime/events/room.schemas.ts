import { z } from 'zod'
import { XU_MAX_STAKE, XU_MIN_STAKE } from '../../modules/xu/xu.constants.js'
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

export const MIN_NICKNAME_LENGTH = 2
export const MAX_NICKNAME_LENGTH = 24
export const MAX_ROOM_NAME_LENGTH = 80
const nicknameSchema = z.string({ error: 'Nhập nickname hợp lệ.' }).trim()
  .min(MIN_NICKNAME_LENGTH, `Nickname cần từ ${MIN_NICKNAME_LENGTH} đến ${MAX_NICKNAME_LENGTH} ký tự.`)
  .max(MAX_NICKNAME_LENGTH, `Nickname cần từ ${MIN_NICKNAME_LENGTH} đến ${MAX_NICKNAME_LENGTH} ký tự.`)
export const roomCodeSchema = z.string({ error: 'Nhập mã phòng.' }).trim()
  .min(1, 'Nhập mã phòng.').max(12, 'Mã phòng không hợp lệ.').transform(value => value.toUpperCase())
export const createRoomSchema = z.strictObject({
  nickname: nicknameSchema,
  name: z.string({ error: 'Nhập tên phòng.' }).trim().min(1, 'Nhập tên phòng.')
    .max(MAX_ROOM_NAME_LENGTH, `Tên phòng tối đa ${MAX_ROOM_NAME_LENGTH} ký tự.`),
  game: z.enum(['CARO', 'PICTIONARY', 'CHESS', 'XIANGQI', 'UNO', 'MEONO'], { error: 'Chọn trò chơi hợp lệ.' }),
  password: z.string().min(1).max(64).optional(),
  settings: settingsSchema.optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE'], { error: 'Chọn công khai hoặc riêng tư.' })
})
export const virtualJoinTermsSchema = z.strictObject({
  virtualRoom: z.literal(true),
  roomId: z.string().uuid(),
  game: createRoomSchema.shape.game,
  botPractice: z.boolean(),
  xuStake: z.union([z.literal(0), z.number().int().min(XU_MIN_STAKE).max(XU_MAX_STAKE)])
})
export const joinRoomSchema = z.strictObject({
  confirmedTerms: virtualJoinTermsSchema.optional(),
  password: z.string().max(64).optional(),
  spectator: z.boolean().optional(),
  nickname: nicknameSchema,
  code: roomCodeSchema
})
