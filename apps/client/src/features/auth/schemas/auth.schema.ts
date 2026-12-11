import { z } from 'zod'
export const loginSchema = z.strictObject({
  login: z.string().trim().min(1, 'Nhập email hoặc username.'),
  password: z.string().min(1, 'Nhập mật khẩu.')
})
export const registerSchema = z.strictObject({
  username: z.string().regex(/^[a-zA-Z0-9_]{3,24}$/, 'Username cần 3–24 chữ, số hoặc gạch dưới.'),
  email: z.email('Email chưa hợp lệ.'),
  displayName: z.string().trim().min(2).max(24),
  password: z
    .string()
    .min(10, 'Mật khẩu cần ít nhất 10 ký tự.')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Mật khẩu tối đa 72 byte.')
})
