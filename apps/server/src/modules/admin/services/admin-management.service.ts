import { Prisma, type Account, type PrismaClient } from '@prisma/client'
import { hash } from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { PublicError } from '../../../shared/errors/public.error.js'
import { errorSummary, logger, prismaErrorCode } from '../../../infrastructure/logger/logger.js'
import { adminBus } from '../../../infrastructure/messaging/admin.bus.js'
import { consumeAdminWrite } from '../../../infrastructure/cache/admin-write-limiter.js'
import { remoteRooms } from './admin-rooms.js'
import { banHistory } from './admin-appeals.service.js'
import { requireStepUp } from './admin-step-up.js'
import { password } from '../../auth/validators/auth.schema.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { isOnline, onlineAccountIds } from '../../../infrastructure/cache/presence.cache.js'
import { requireAdmin, searchText } from '../../cosmetics/cosmetics.service.js'
import { pageQuery } from '../../cosmetics/cosmetics.schemas.js'
import type { LobbyStore } from '../../rooms/services/room.service.js'

const DAY = 86400000,
  OFFSET = 7 * 3600000
const dateLabel = (date: Date) => new Date(date.getTime() + OFFSET).toISOString().slice(0, 10)
const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v)
export function adminPeriod(query: unknown, now = new Date()) {
  const input = z
    .object({
      range: z.enum(['today', '7d', '30d', 'custom']).default('7d'),
      from: dateInput.optional(),
      to: dateInput.optional(),
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']).optional(),
      mode: z.enum(['CASUAL', 'RANKED']).optional()
    })
    .parse(query)
  const today = new Date(dateLabel(now) + 'T00:00:00+07:00')
  const from =
    input.range === 'custom' && input.from
      ? new Date(input.from + 'T00:00:00+07:00')
      : new Date(
          today.getTime() - (input.range === '30d' ? 29 : input.range === '7d' ? 6 : 0) * DAY
        )
  const to =
    input.range === 'custom' && input.to
      ? new Date(new Date(input.to + 'T00:00:00+07:00').getTime() + DAY)
      : new Date(today.getTime() + DAY)
  if (
    (input.range === 'custom' && (!input.from || !input.to)) ||
    to <= from ||
    to.getTime() - from.getTime() > 90 * DAY
  )
    throw new PublicError(400, 'DATE_RANGE', 'Chọn khoảng ngày hợp lệ, tối đa 90 ngày.')
  return { from, to, game: input.game, mode: input.mode }
}
const select = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  avatarUrl: true,
  role: true,
  isGuest: true,
  bannedUntil: true,
  createdAt: true,
  wallet: { select: { balance: true } },
  _count: { select: { ownedSkins: true } }
} satisfies Prisma.AccountSelect
type UserRow = Prisma.AccountGetPayload<{ select: typeof select }>
const managed = (a: { username: string | null }) =>
  Boolean(
    process.env.ADMIN_USERNAME && a.username === process.env.ADMIN_USERNAME.trim().toLowerCase()
  )
function userView(a: UserRow, actor: Account) {
  const { wallet, _count, email, ...rest } = a
  return {
    ...rest,
    ...(actor.role === 'ADMIN' ? { email } : {}),
    balance: wallet?.balance ?? 0,
    ownedSkins: _count.ownedSkins,
    online: isOnline(a.id),
    managedByEnv: managed(a)
  }
}
const reasonInput = z.string().trim().min(3).max(300)
export type StatsSection = 'counters' | 'period' | 'series' | 'recentUsers' | 'recentAudit' | 'activity'
const STATS_CONCURRENCY = 3
/** Runs query thunks in groups of STATS_CONCURRENCY, preserving result order. */
async function batched<T extends readonly (() => Promise<unknown>)[]>(
  tasks: T
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const results: unknown[] = []
  for (let i = 0; i < tasks.length; i += STATS_CONCURRENCY)
    results.push(...(await Promise.all(tasks.slice(i, i + STATS_CONCURRENCY).map((task) => task()))))
  return results as { [K in keyof T]: Awaited<ReturnType<T[K]>> }
}
function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !/password|secret|token|credential/i.test(k))
      .map(([k, v]) => [k, scrub(v)])
  )
}
export class AdminManagementService {
  constructor(
    private readonly db: PrismaClient,
    private readonly store?: LobbyStore
  ) {}
  async users(actor: Account, query: unknown) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).optional(),
        role: z.enum(['PLAYER', 'MODERATOR', 'ADMIN']).optional(),
        kind: z.enum(['registered', 'guest']).optional(),
        status: z.enum(['active', 'banned', 'online', 'offline']).optional(),
        sort: z.enum(['createdAt', 'displayName', 'username']).default('createdAt'),
        direction: z.enum(['asc', 'desc']).default('desc'),
        // Calendar days in Asia/Bangkok, both inclusive.
        createdFrom: dateInput.optional(),
        createdTo: dateInput.optional()
      })
      .refine((v) => !v.createdFrom || !v.createdTo || v.createdFrom <= v.createdTo, {
        message: 'Ngày bắt đầu phải trước ngày kết thúc.',
        path: ['createdTo']
      })
      .parse(query)
    const bangkokDay = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') - OFFSET)
    const created =
      i.createdFrom || i.createdTo
        ? {
            createdAt: {
              ...(i.createdFrom ? { gte: bangkokDay(i.createdFrom) } : {}),
              ...(i.createdTo ? { lt: new Date(bangkokDay(i.createdTo).getTime() + DAY) } : {})
            }
          }
        : {}
    const where: Prisma.AccountWhereInput = {
      ...created,
      ...(i.q
        ? {
            OR: [
              { username: searchText(i.q) },
              { displayName: searchText(i.q) },
              ...(actor.role === 'ADMIN' ? [{ email: searchText(i.q) }] : [])
            ]
          }
        : {}),
      ...(i.role ? { role: i.role } : {}),
      ...(i.kind ? { isGuest: i.kind === 'guest' } : {}),
      ...(i.status === 'banned'
        ? { bannedUntil: { gt: new Date() } }
        : i.status === 'active'
          ? { AND: [{ OR: [{ bannedUntil: null }, { bannedUntil: { lte: new Date() } }] }] }
          : i.status === 'online'
            ? { id: { in: onlineAccountIds() } }
            : i.status === 'offline'
              ? { id: { notIn: onlineAccountIds() } }
              : {})
    }
    const [items, total] = await Promise.all([
      this.db.account.findMany({
        where,
        select,
        orderBy: [{ [i.sort]: i.direction }, { id: 'asc' }],
        skip: (i.page - 1) * i.pageSize,
        take: i.pageSize
      }),
      this.db.account.count({ where })
    ])
    return {
      items: items.map((a) => userView(a, actor)),
      total,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(total / i.pageSize)
    }
  }
  async detail(actor: Account, id: string) {
    const user = await this.db.account.findUnique({ where: { id }, select })
    if (!user) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.')
    const [ratings, matches, audit] = await Promise.all([
      this.db.rating.findMany({
        where: { accountId: id },
        select: { game: true, rating: true, played: true, wins: true, losses: true, draws: true }
      }),
      this.db.matchParticipant.findMany({
        where: { accountId: id },
        select: { match: { select: { id: true, game: true, status: true, endedAt: true } } },
        orderBy: { match: { startedAt: 'desc' } },
        take: 10
      }),
      this.audit({ targetId: id, pageSize: 10 }, actor)
    ])
    const bans = await banHistory(this.db, id)
    // Appeals live in a new table; before its migration is deployed the list is simply unavailable.
    const appeals = await this.db.banAppeal
      .findMany({ where: { accountId: id }, orderBy: { createdAt: 'desc' }, take: 20 })
      .catch((error: unknown) => {
        if (prismaErrorCode(error) === 'P2021') return null
        throw error
      })
    return {
      user: userView(user, actor),
      ratings,
      recentMatches: matches.map((m) => m.match),
      audit: audit.items,
      banHistory: bans.entries,
      suggestedBanDays: bans.suggestedDays,
      appeals
    }
  }
  async create(actor: Account, body: unknown, sessionId?: string) {
    requireAdmin(actor)
    const i = z
      .strictObject({
        username: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9_]{3,24}$/),
        displayName: z.string().trim().min(2).max(24),
        email: z.string().email().optional(),
        password,
        role: z.enum(['PLAYER', 'MODERATOR']).default('PLAYER')
      })
      .parse(body)
    if (i.role === 'MODERATOR') await requireStepUp({ account: actor, sessionId })
    const passwordHash = await hash(i.password, 12)
    return serialTransaction(this.db, async (tx) => {
      const a = await tx.account.create({
        data: {
          username: i.username,
          displayName: i.displayName,
          email: i.email?.toLowerCase(),
          role: i.role,
          isGuest: false,
          passwordHash
        },
        select
      })
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'USER_CREATE',
          targetId: a.id,
          details: { username: a.username, role: a.role }
        }
      })
      return userView(a, actor)
    })
  }
  async mutate(
    actor: Account,
    id: string,
    type: 'profile' | 'role' | 'ban' | 'revoke',
    body: unknown
  ) {
    if (type !== 'ban') requireAdmin(actor)
    if (type === 'ban')
      z.strictObject({ days: z.number().int().min(0).max(365), reason: reasonInput }).parse(body)
    if (type === 'role')
      z.strictObject({ role: z.enum(['PLAYER', 'MODERATOR', 'ADMIN']), reason: reasonInput }).parse(
        body
      )
    if (type === 'revoke') z.strictObject({ reason: reasonInput }).parse(body)
    const reason = z.object({ reason: reasonInput }).parse(body).reason
    const result = await serialTransaction(this.db, async (tx) => {
      const a = await tx.account.findUnique({ where: { id } })
      if (!a) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.')
      if (managed(a))
        throw new PublicError(
          403,
          'PROTECTED_ACCOUNT',
          'Tài khoản này được bảo vệ. Tài khoản từ env được quản lý qua cấu hình máy chủ.'
        )
      if (a.id === actor.id)
        throw new PublicError(
          403,
          'SELF_ACTION',
          'Không thể tự thao tác trên tài khoản của mình tại trang quản trị. Hãy dùng trang hồ sơ cá nhân.'
        )
      if (type === 'profile' && a.role === 'ADMIN')
        throw new PublicError(
          403,
          'ADMIN_PROFILE',
          'Không thể sửa hồ sơ hoặc email của quản trị viên khác. Quản trị viên tự cập nhật ở trang hồ sơ cá nhân.'
        )
      let data: Prisma.AccountUpdateInput = {},
        revoke = false,
        details: Prisma.InputJsonObject = { reason }
      if (type === 'profile') {
        const i = z
          .strictObject({
            displayName: z.string().trim().min(2).max(24),
            email: z.string().email().nullable(),
            reason: reasonInput
          })
          .parse(body)
        data = { displayName: i.displayName, email: i.email?.toLowerCase() ?? null }
        details = {
          reason,
          before: { displayName: a.displayName, email: a.email },
          after: { displayName: i.displayName, email: i.email }
        }
      }
      if (type === 'role') {
        const role = z.object({ role: z.enum(['PLAYER', 'MODERATOR', 'ADMIN']) }).parse(body).role
        if (a.isGuest) throw new PublicError(400, 'GUEST', 'Không đổi vai trò của khách.')
        if (
          a.role === 'ADMIN' &&
          role !== 'ADMIN' &&
          (await tx.account.count({ where: { role: 'ADMIN', isGuest: false } })) <= 1
        )
          throw new PublicError(409, 'LAST_ADMIN', 'Phải giữ ít nhất một quản trị viên.')
        data = { role }
        revoke = true
        details = { reason, before: a.role, after: role }
      }
      if (type === 'ban') {
        if (a.role !== 'PLAYER' || a.isGuest)
          throw new PublicError(403, 'PROTECTED_ROLE', 'Chỉ khóa tài khoản người chơi đã đăng ký.')
        const days = z.object({ days: z.number().int().min(0).max(365) }).parse(body).days
        data = { bannedUntil: days ? new Date(Date.now() + days * DAY) : null }
        revoke = days > 0
        details = { reason, days }
      }
      if (type === 'revoke') revoke = true
      if (revoke) await tx.session.deleteMany({ where: { accountId: id } })
      const updated = await tx.account.update({ where: { id }, data, select })
      await tx.auditLog.create({
        data: { actorId: actor.id, action: 'USER_' + type.toUpperCase(), targetId: id, details }
      })
      return { user: userView(updated, actor), revoke }
    })
    // Through the admin bus so sockets on every API process of this namespace are disconnected.
    if (result.revoke) await adminBus.publish({ type: 'revoke', accountId: id })
    return result.user
  }
  /**
   * ADMIN resets the password of a registered PLAYER/MODERATOR. Without a password in the body a random one
   * is generated and returned once. All sessions are revoked; the audit never contains the password.
   */
  async resetPassword(actor: Account, id: string, body: unknown) {
    requireAdmin(actor)
    const i = z.strictObject({ reason: reasonInput, password: password.optional() }).parse(body)
    const generated = i.password ? undefined : 'Mg-' + randomBytes(12).toString('base64url')
    const passwordHash = await hash(i.password ?? generated!, 12)
    await serialTransaction(this.db, async (tx) => {
      const a = await tx.account.findUnique({ where: { id } })
      if (!a) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.')
      if (managed(a) || a.id === actor.id || a.isGuest || a.role === 'ADMIN')
        throw new PublicError(
          403,
          'PROTECTED_ACCOUNT',
          'Chỉ đặt lại mật khẩu cho người chơi hoặc điều hành viên đã đăng ký, không phải quản trị viên hay chính bạn.'
        )
      await tx.account.update({ where: { id }, data: { passwordHash } })
      await tx.session.deleteMany({ where: { accountId: id } })
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'USER_PASSWORD_RESET',
          targetId: id,
          details: { reason: i.reason, generated: Boolean(generated) }
        }
      })
    })
    await adminBus.publish({ type: 'revoke', accountId: id })
    return { ok: true, ...(generated ? { generatedPassword: generated } : {}) }
  }
  /** Applies ban/unban/revoke to up to 50 accounts; each account is its own audited transaction. */
  async bulk(actor: Account, body: unknown) {
    const i = z
      .strictObject({
        action: z.enum(['ban', 'unban', 'revoke']),
        ids: z.array(z.string().uuid()).min(1).max(50),
        days: z.number().int().min(1).max(365).optional(),
        reason: reasonInput
      })
      .refine((v) => v.action !== 'ban' || v.days !== undefined, { message: 'Chọn thời hạn khóa.', path: ['days'] })
      .parse(body)
    if (i.action === 'revoke') requireAdmin(actor)
    const ids = [...new Set(i.ids)]
    // Each account counts against the admin write budget; the request itself already used one token.
    for (let n = 1; n < ids.length; n++)
      if (!(await consumeAdminWrite(actor.id)))
        throw new PublicError(429, 'ADMIN_RATE_LIMIT', 'Vượt giới hạn thao tác quản trị mỗi phút. Hãy chọn ít người hơn hoặc chờ một phút.')
    const results: Array<{ id: string; ok: boolean; code?: string; error?: string }> = []
    for (const id of ids) {
      try {
        if (i.action === 'revoke') await this.mutate(actor, id, 'revoke', { reason: i.reason })
        else await this.mutate(actor, id, 'ban', { days: i.action === 'ban' ? i.days : 0, reason: i.reason })
        results.push({ id, ok: true })
      } catch (error) {
        if (error instanceof PublicError) results.push({ id, ok: false, code: error.code, error: error.message })
        else {
          logger.error('Bulk admin action failed: ' + errorSummary(error))
          results.push({ id, ok: false, code: 'INTERNAL', error: 'Không xử lý được tài khoản này, hãy thử lại.' })
        }
      }
    }
    return { results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }
  }
  async audit(query: unknown, actor?: Account) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).optional(),
        action: z.string().max(80).optional(),
        targetId: z.string().max(100).optional(),
        actorId: z.string().uuid().optional(),
        from: dateInput.optional(),
        to: dateInput.optional()
      })
      .parse(query)
    const where: Prisma.AuditLogWhereInput = {
      ...(i.q
        ? {
            OR: [
              { action: searchText(i.q) },
              { actorId: searchText(i.q) },
              { targetId: searchText(i.q) }
            ]
          }
        : {}),
      ...(i.action ? { action: i.action } : {}),
      ...(i.targetId ? { targetId: i.targetId } : {}),
      ...(actor?.role === 'MODERATOR'
        ? { actorId: actor.id }
        : i.actorId
          ? { actorId: i.actorId }
          : {}),
      ...(i.from || i.to
        ? {
            createdAt: {
              ...(i.from ? { gte: new Date(i.from + 'T00:00:00+07:00') } : {}),
              ...(i.to ? { lt: new Date(new Date(i.to + 'T00:00:00+07:00').getTime() + DAY) } : {})
            }
          }
        : {})
    }
    const [rows, total] = await Promise.all([
      this.db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (i.page - 1) * i.pageSize,
        take: i.pageSize
      }),
      this.db.auditLog.count({ where })
    ])
    const ids = [...new Set(rows.flatMap((r) => [r.actorId, ...(r.targetId ? [r.targetId] : [])]))]
    const names = new Map(
      (
        await this.db.account.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true }
        })
      ).map((a) => [a.id, a.displayName])
    )
    return {
      items: rows.map((r) => ({
        ...r,
        details: scrub(r.details),
        actorName: names.get(r.actorId) ?? r.actorId,
        targetName: r.targetId ? (names.get(r.targetId) ?? r.targetId) : null
      })),
      total,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(total / i.pageSize)
    }
  }
  async stats(actor: Account, query: unknown) {
    const p = adminPeriod(query),
      period = { gte: p.from, lt: p.to },
      previous = {
        gte: new Date(p.from.getTime() - (p.to.getTime() - p.from.getTime())),
        lt: p.from
      }
    const filter: Prisma.MatchRecordWhereInput = {
      ...(p.game ? { game: p.game } : {}),
      ...(p.mode ? { mode: p.mode } : {})
    }
    // Sections run one after another, at most STATS_CONCURRENCY queries at a time, so the dashboard
    // never exhausts a small shared connection pool; a failing section is reported on its own.
    const errors: Partial<Record<StatsSection, string>> = {}
    const section = async <T>(name: StatsSection, load: () => Promise<T>): Promise<T | null> => {
      try {
        return await load()
      } catch (error) {
        if (error instanceof PublicError) throw error
        logger.error(`Admin stats section ${name} failed: ` + errorSummary(error))
        errors[name] = 'UNAVAILABLE'
        return null
      }
    }
    const counters = await section('counters', async () => {
      const [registered, guests, banned, openReports, skins] = await batched([
        () => this.db.account.count({ where: { isGuest: false } }),
        () => this.db.account.count({ where: { isGuest: true } }),
        () => this.db.account.count({ where: { bannedUntil: { gt: new Date() } } }),
        () => this.db.report.count({ where: { status: 'OPEN' } }),
        () => this.db.skinItem.count()
      ] as const)
      return { registered, guests, banned, openReports, skins }
    })
    const metrics = await section('period', async () => {
      const [newUsers, finishedMatches, abortedMatches, purchases, spent, prevUsers, prevMatches, prevPurchases, games] =
        await batched([
          () => this.db.account.count({ where: { isGuest: false, createdAt: period } }),
          () => this.db.matchRecord.count({ where: { ...filter, status: 'FINISHED', endedAt: period } }),
          () => this.db.matchRecord.count({ where: { ...filter, status: 'ABORTED', endedAt: period } }),
          () => this.db.walletTransaction.count({ where: { kind: 'PURCHASE', createdAt: period } }),
          () =>
            this.db.walletTransaction
              .aggregate({ where: { kind: 'PURCHASE', createdAt: period }, _sum: { amount: true } })
              .then((r) => r._sum.amount ?? 0),
          () => this.db.account.count({ where: { isGuest: false, createdAt: previous } }),
          () => this.db.matchRecord.count({ where: { ...filter, status: 'FINISHED', endedAt: previous } }),
          () => this.db.walletTransaction.count({ where: { kind: 'PURCHASE', createdAt: previous } }),
          () =>
            this.db.matchRecord
              .groupBy({ by: ['game'], where: { ...filter, status: 'FINISHED', endedAt: period }, _count: true })
              .then((rows) => rows.map((g) => ({ game: g.game as string, count: g._count })))
        ] as const)
      return {
        period: { newUsers, finishedMatches, abortedMatches, purchases, spentCoins: -Number(spent) },
        previous: { newUsers: prevUsers, finishedMatches: prevMatches, purchases: prevPurchases },
        games
      }
    })
    // Bucket timestamps per Asia/Bangkok day in JS instead of database-specific SQL; the range is capped at 90 days.
    const series = await section('series', async () => {
      const [users, matches, buys] = await batched([
        () => this.db.account.findMany({ where: { isGuest: false, createdAt: period }, select: { createdAt: true } }),
        () =>
          this.db.matchRecord.findMany({
            where: { ...filter, status: 'FINISHED', endedAt: period },
            select: { endedAt: true }
          }),
        () =>
          this.db.walletTransaction.findMany({
            where: { kind: 'PURCHASE', createdAt: period },
            select: { createdAt: true }
          })
      ] as const)
      const tally = (dates: Array<Date | null>) => {
        const counts = new Map<string, number>()
        for (const d of dates) if (d) counts.set(dateLabel(d), (counts.get(dateLabel(d)) ?? 0) + 1)
        return counts
      }
      const um = tally(users.map((u) => u.createdAt)),
        mm = tally(matches.map((m) => m.endedAt)),
        sm = tally(buys.map((b) => b.createdAt))
      const rows = []
      for (let t = p.from.getTime(); t < p.to.getTime(); t += DAY) {
        const date = dateLabel(new Date(t))
        rows.push({ date, users: um.get(date) ?? 0, matches: mm.get(date) ?? 0, purchases: sm.get(date) ?? 0 })
      }
      return rows
    })
    const recentUsers = await section('recentUsers', async () =>
      (
        await this.db.account.findMany({
          where: { isGuest: false },
          select,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 5
        })
      ).map((a) => userView(a, actor))
    )
    const recentAudit = await section('recentAudit', async () => (await this.audit({ pageSize: 5 }, actor)).items)
    // Active = registered account that took part in a match that started in the window (rolling, ending now).
    // Logins and profile edits are not activity signals, so they are deliberately not counted.
    const activity = await section('activity', async () => {
      const now = Date.now()
      const active = (days: number) =>
        this.db.matchParticipant
          .findMany({
            where: { account: { isGuest: false }, match: { startedAt: { gte: new Date(now - days * DAY) } } },
            distinct: ['accountId'],
            select: { accountId: true }
          })
          .then((rows) => rows.length)
      const [dau, wau, mau] = await batched([() => active(1), () => active(7), () => active(30)] as const)
      return { dau, wau, mau }
    })
    return {
      from: dateLabel(p.from),
      to: dateLabel(new Date(p.to.getTime() - DAY)),
      updatedAt: new Date(),
      totals: {
        registered: counters?.registered ?? null,
        guests: counters?.guests ?? null,
        banned: counters?.banned ?? null,
        online: this.store ? onlineAccountIds().length : null,
        // Same scope as /admin/rooms: this process plus rooms other processes published to Redis.
      rooms: this.store ? this.store.allRooms().length + (await remoteRooms().catch(() => [])).length : null,
        openReports: counters?.openReports ?? null,
        skins: counters?.skins ?? null
      },
      period: metrics?.period ?? null,
      previous: metrics?.previous ?? null,
      series: series ?? [],
      games: metrics?.games ?? [],
      recentUsers: recentUsers ?? [],
      recentAudit: recentAudit ?? [],
      activity,
      errors
    }
  }
}
