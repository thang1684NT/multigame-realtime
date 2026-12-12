import { z } from 'zod'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { password } from '../../auth/validators/auth.schema.js'
import { banStatus } from '../../admin/services/admin-appeals.service.js'
export function createAuthService(context: ApplicationContext) {
  const { accounts, limits } = context
  return {
    postAuthGuest: (async (req, res) => accounts.guest(req, res)) satisfies ServiceOperation,
    postAuthRegister: (async (req, res) => {
      if (!limits.consume(req.socket.remoteAddress ?? 'local', 'register', 5, 600_000)) {
        res.status(429)
        return { error: 'Vui lòng chờ trước khi đăng ký tiếp.' }
      }
      const input = z
        .strictObject({
          username: z
            .string()
            .trim()
            .toLowerCase()
            .regex(/^[a-z0-9_]{3,24}$/),
          email: z.email().max(254),
          password,
          displayName: z.string().trim().min(2).max(24)
        })
        .parse(req.body)
      return accounts.register(req, res, input)
    }) satisfies ServiceOperation,
    postAuthLogin: (async (req, res) => {
      if (!limits.consume(req.socket.remoteAddress ?? 'local', 'login', 10, 600_000)) {
        res.status(429)
        return { error: 'Vui lòng chờ trước khi đăng nhập tiếp.' }
      }
      const input = z
        .strictObject({
          login: z.string().trim().min(1).max(254),
          password: z.string().min(1).max(72)
        })
        .parse(req.body)
      const account = await accounts.login(res, input.login, input.password)
      if (!account) {
        res.status(401)
        return { error: 'Thông tin đăng nhập không đúng.' }
      }
      if ('bannedUntil' in account) {
        // Only revealed after the correct password: the player can read the reason and appeal.
        res.status(403)
        return {
          code: 'ACCOUNT_BANNED',
          error: 'Tài khoản đang bị khóa đến ' + account.bannedUntil.toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok' }) + '.',
          ...(await banStatus(context.prisma, account.accountId, account.bannedUntil))
        }
      }
      return account
    }) satisfies ServiceOperation,
    postAuthLogout: (async (req, res) => {
      await accounts.logout(req, res)
      return { ok: true }
    }) satisfies ServiceOperation
  }
}
