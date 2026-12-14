import { z } from 'zod'
import { mediaPath } from '../media/media.service.js'

export const skinCategory = z.enum([
  'BOARD', 'PIECES', 'MOVE_EFFECT', 'CAPTURE_EFFECT', 'SOUND', 'BOARD_FRAME', 'PLAYER_FRAME',
  'XQ_BOARD', 'XQ_PIECES', 'XQ_MOVE_EFFECT', 'XQ_CAPTURE_EFFECT', 'XQ_SOUND', 'XQ_BOARD_FRAME', 'XQ_PLAYER_FRAME',
  'UNO_TABLE', 'UNO_CARDS', 'UNO_UI', 'UNO_SOUND'
])
const unoBasePath = z.string().max(200).regex(/^\/skins\/uno\/[a-zA-Z0-9_/-]+$/).refine(value => !value.includes('..'))
const color = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'Màu phải có dạng #RRGGBB.')
export const assetUrl = z.union([
  mediaPath,
  z.string().max(200).regex(/^\/skins\/[a-zA-Z0-9_/-]+\.(?:png|webp|jpg|jpeg)$/).refine(value => !value.includes('..'))
])
// Sound effects live as static files; Cloudinary audio would need a separate video resource pipeline.
export const audioAssetUrl = z.string().max(200).regex(/^\/skins\/[a-zA-Z0-9_/-]+\.(?:ogg|mp3|wav)$/).refine(value => !value.includes('..'))
const xiangqiPiece = z.strictObject({
  K: assetUrl, A: assetUrl, B: assetUrl, N: assetUrl, R: assetUrl, C: assetUrl, P: assetUrl, HIDDEN: assetUrl
}).partial()
const xiangqiPieces = z.strictObject({ red: xiangqiPiece.optional(), black: xiangqiPiece.optional() })
export const skinTheme = z.strictObject({
  captureEffect: z.enum(['classic', 'sakura-blossom']).optional(),
  finisherEffect: z.enum(['classic', 'sakura-moonfall']).optional(),
  announcementStyle: z.enum(['classic', 'sakura-scroll']).optional(),
  announcementMs: z.number().int().min(2000).max(3000).optional(),
  effectIntensity: z.number().min(0.5).max(1.5).optional(),
  preset: z.enum(['classic', 'sakura', 'ember', 'aurora', 'thuy-mac', 'uno-default', 'uno-neon']).optional(),
  unoTableLandscape: assetUrl.optional(),
  unoTablePortrait: assetUrl.optional(),
  unoCardBack: assetUrl.optional(),
  unoUiBase: unoBasePath.optional(),
  unoSfxBase: unoBasePath.optional(),
  sound: z.enum(['classic', 'bamboo', 'soft', 'crystal']).optional(),
  backgroundImage: assetUrl.optional(),
  boardTexture: assetUrl.optional(),
  boardImage: assetUrl.optional(),
  gridImage: assetUrl.optional(),
  pieces: xiangqiPieces.optional(),
  moveSprite: assetUrl.optional(),
  captureSprite: assetUrl.optional(),
  moveSound: audioAssetUrl.optional(),
  captureSound: audioAssetUrl.optional(),
  checkSound: audioAssetUrl.optional(),
  avatarFrame: assetUrl.optional(),
  frameImage: assetUrl.optional(),
  boardLight: color.optional(), boardDark: color.optional(), accent: color.optional(), frame: color.optional(),
  whiteFill: color.optional(), whiteShade: color.optional(), blackFill: color.optional(), blackShade: color.optional()
})
export const skinInput = z.strictObject({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,59}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).default(''),
  game: z.enum(['CHESS', 'XIANGQI', 'UNO', '']).default(''),
  sellIndividually: z.boolean().default(true),
  acceptsXu: z.boolean().default(false),
  xuPrice: z.number().int().min(0).max(10000000).default(0),
  category: skinCategory,
  rarity: z.enum(['COMMON', 'RARE', 'EPIC', 'LEGENDARY']).default('COMMON'),
  price: z.number().int().min(0).max(1000000),
  active: z.boolean().default(true), featured: z.boolean().default(false),
  previewImage: assetUrl.nullable().optional(),
  collection: z.string().trim().max(80).default(''),
  theme: skinTheme.default({}), sortOrder: z.number().int().min(0).max(10000).default(0)
})
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
})
