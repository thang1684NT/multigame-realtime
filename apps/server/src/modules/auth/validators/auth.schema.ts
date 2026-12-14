import { z } from 'zod'
import { mediaPath } from '../../media/media.service.js'
export const password = z
  .string()
  .min(10, 'Mật khẩu cần ít nhất 10 ký tự.')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Mật khẩu tối đa 72 byte.')
export const profile = z.strictObject({
  displayName: z.string().trim().min(2).max(24),
  avatarUrl: z
    .union([mediaPath, z.url().refine((url) => url.startsWith('https://')), z.literal('')])
    .optional(),
  settings: z
    .strictObject({
      sound: z.boolean().optional(),
      notifications: z.boolean().optional(),
      chatFilter: z.boolean().optional(),
      hideOnline: z.boolean().optional(),
      language: z.enum(['vi', 'en']).optional()
    })
    .optional()
})
export const uuid = z.string().uuid()
