import type { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { password } from '../../auth/validators/auth.schema.js'

const adminConfig = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/),
  password,
  displayName: z.string().trim().min(2).max(24),
  email: z.email().max(254).optional()
})

export function readAdminConfig(env: NodeJS.ProcessEnv) {
  if (!env.ADMIN_USERNAME?.trim() && !env.ADMIN_PASSWORD) return null
  const result = adminConfig.safeParse({
    username: env.ADMIN_USERNAME,
    password: env.ADMIN_PASSWORD,
    displayName: env.ADMIN_DISPLAY_NAME?.trim() || 'Quản trị viên',
    email: env.ADMIN_EMAIL?.trim().toLowerCase() || undefined
  })
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.')).join(', ')
    throw new Error(`Cấu hình admin trong .env không hợp lệ (${fields}). Kiểm tra ADMIN_USERNAME và ADMIN_PASSWORD; mật khẩu cần ít nhất 10 ký tự, tối đa 72 byte.`)
  }
  return result.data
}

export async function bootstrapAdmin(prisma: PrismaClient, env: NodeJS.ProcessEnv = process.env) {
  const config = readAdminConfig(env)
  if (!config) return null
  const existing = await prisma.account.findUnique({ where: { username: config.username } })
  if (existing?.isGuest) throw new Error('Không thể dùng tài khoản khách làm admin từ .env.')
  const passwordChanged = !existing?.passwordHash ||
    !await bcrypt.compare(config.password, existing.passwordHash)
  const changed = !existing || passwordChanged || existing.role !== 'ADMIN' ||
    existing.displayName !== config.displayName ||
    (config.email !== undefined && existing.email !== config.email)
  if (!changed) return { username: config.username, status: 'unchanged' as const }

  const passwordHash = passwordChanged
    ? await bcrypt.hash(config.password, 12)
    : existing!.passwordHash!
  return prisma.$transaction(async tx => {
    const data = {
      displayName: config.displayName,
      passwordHash,
      isGuest: false,
      role: 'ADMIN',
      ...(config.email ? { email: config.email } : {})
    }
    const account = await tx.account.upsert({
      where: { username: config.username },
      create: { username: config.username, ...data },
      update: data
    })
    if (existing && passwordChanged)
      await tx.session.deleteMany({ where: { accountId: account.id } })
    await tx.auditLog.create({
      data: {
        actorId: 'env-bootstrap',
        action: existing ? 'ADMIN_ENV_UPDATE' : 'ADMIN_ENV_CREATE',
        targetId: account.id,
        details: { username: config.username, role: 'ADMIN' }
      }
    })
    return { username: config.username, status: existing ? 'updated' as const : 'created' as const }
  })
}
