import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { PublicError } from '../../../shared/errors/public.error.js'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { accountEvents, publicAccount } from '../../auth/services/auth.service.js'
import { password, profile, uuid } from '../../auth/validators/auth.schema.js'
import type { UsersHttpRepository } from '../repositories/users.http.repository.js'
export function createUsersService(context: ApplicationContext, repository: UsersHttpRepository) {
  const { accounts } = context
  return {
    getMe: (async (_req, _res, ctx) => {
      const where = { accountId: ctx.account.id }
      const fields = { id: true, rating: true, peakRating: true, placementPlayed: true, played: true,
        wins: true, losses: true, draws: true } as const
      const [ratings, xiangqiRatings, chessRatings, achievements] = await Promise.all([
        repository.rating_findMany({ where }),
        repository.xiangqiRating_findMany({ where, select: { ...fields, variant: true } }),
        repository.chessRating_findMany({ where, select: { ...fields, pool: true } }),
        repository.achievement_findMany({ where })
      ])
      return { ...publicAccount(ctx.account), ratings, xiangqiRatings, chessRatings, achievements }
    }) satisfies ServiceOperation,
    patchMe: (async (req, _res, ctx) => {
      const input = profile.parse(req.body)
      if (input.avatarUrl?.startsWith('https://') && input.avatarUrl !== ctx.account.avatarUrl)
        throw new z.ZodError([{ code: 'custom', path: ['avatarUrl'], message: 'Vui lòng tải ảnh lên từ thiết bị.' }])
      const previous = (
        ctx.account.settings && typeof ctx.account.settings === 'object' ? ctx.account.settings : {}
      ) as Record<string, Prisma.JsonValue>
      const renamed = input.displayName !== ctx.account.displayName
      if (
        renamed &&
        !ctx.account.isGuest &&
        typeof previous.nameChangedAt === 'number' &&
        Date.now() - previous.nameChangedAt < 7 * 86400000
      )
        throw new z.ZodError([
          {
            code: 'custom',
            path: ['displayName'],
            message: 'Bạn có thể đổi tên một lần mỗi 7 ngày.'
          }
        ])
      const settings = {
        ...previous,
        ...input.settings,
        ...(renamed && !ctx.account.isGuest ? { nameChangedAt: Date.now() } : {})
      }
      return publicAccount(
        await repository.account_update({
          where: { id: ctx.account.id },
          data: { ...input, settings, ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl || null } : {}) }
        })
      )
    }) satisfies ServiceOperation,
    postMePassword: (async (req, res, ctx) => {
      const input = z
        .strictObject({ oldPassword: z.string().min(1).max(72), newPassword: password })
        .parse(req.body)
      const bcrypt = (await import('bcryptjs')).default
      if (
        !ctx.account.passwordHash ||
        !(await bcrypt.compare(input.oldPassword, ctx.account.passwordHash))
      ) {
        res.status(403)
        return { error: 'Mật khẩu hiện tại không đúng.' }
      }
      if (!ctx.sessionId) throw new PublicError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập lại.')
      const passwordHash = await bcrypt.hash(input.newPassword, 12)
      const replacement = accounts.prepareSession(ctx.account.id)
      const account = await repository.changePassword(
        ctx.sessionId, ctx.account.passwordHash, passwordHash, replacement.data
      )
      if (!account)
        throw new PublicError(409, 'CREDENTIALS_CHANGED', 'Mật khẩu hoặc phiên đã thay đổi. Vui lòng đăng nhập lại.')
      accountEvents.emit('revoked', { accountId: account.id })
      replacement.setCookie(res)
      return { account: publicAccount(account), ok: true }
    }) satisfies ServiceOperation,
    getPlayers: (async (req) => {
      const query = z
        .string()
        .trim()
        .max(40)
        .parse(req.query.query ?? '')
        .toLowerCase()
      return repository.account_findMany({
        where: { isGuest: false, username: { contains: query } },
        select: { id: true, username: true, displayName: true, avatarUrl: true },
        take: 20
      })
    }) satisfies ServiceOperation,
    getPlayersId: (async (req, res) => {
      const id = uuid.parse(req.params.id)
      const user = await repository.account_findUnique({
        where: { id },
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarUrl: true,
          ratings: true,
          xiangqiRatings: { select: { id: true, variant: true, rating: true, peakRating: true, placementPlayed: true, played: true, wins: true, losses: true, draws: true } },
          chessRatings: { select: { id: true, pool: true, rating: true, peakRating: true,
            placementPlayed: true, played: true, wins: true, losses: true, draws: true } },
          achievements: true
        }
      })
      if (!user) res.status(404)
      return user ?? { error: 'Không tìm thấy người chơi.' }
    }) satisfies ServiceOperation
  }
}
