import { z } from 'zod'
import { mediaPath } from '../media/media.service.js'

export const skinCategory = z.enum(['BOARD', 'PIECES', 'MOVE_EFFECT', 'CAPTURE_EFFECT', 'SOUND', 'BOARD_FRAME', 'PLAYER_FRAME'])
const color = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'Màu phải có dạng #RRGGBB.')
export const assetUrl = z.union([
  mediaPath,
  z.string().max(200).regex(/^\/skins\/[a-zA-Z0-9_/-]+\.(?:png|webp|jpg|jpeg)$/).refine(value => !value.includes('..'))
])
export const skinTheme = z.strictObject({
  captureEffect: z.enum(['classic', 'sakura-blossom']).optional(),
  finisherEffect: z.enum(['classic', 'sakura-moonfall']).optional(),
  announcementStyle: z.enum(['classic', 'sakura-scroll']).optional(),
  announcementMs: z.number().int().min(2000).max(3000).optional(),
  effectIntensity: z.number().min(0.5).max(1.5).optional(),
  preset: z.enum(['classic', 'sakura', 'ember', 'aurora']).optional(),
  sound: z.enum(['classic', 'bamboo', 'soft', 'crystal']).optional(),
  backgroundImage: assetUrl.optional(),
  boardTexture: assetUrl.optional(),
  frameImage: assetUrl.optional(),
  boardLight: color.optional(), boardDark: color.optional(), accent: color.optional(), frame: color.optional(),
  whiteFill: color.optional(), whiteShade: color.optional(), blackFill: color.optional(), blackShade: color.optional()
})
export const skinInput = z.strictObject({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,59}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).default(''),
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
