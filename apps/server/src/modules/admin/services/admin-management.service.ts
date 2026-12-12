import { Prisma, type Account, type PrismaClient } from '@prisma/client'
import { hash } from 'bcryptjs'
import { z } from 'zod'
import { PublicError } from '../../../shared/errors/public.error.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { isOnline, onlineAccountIds } from '../../../infrastructure/cache/presence.cache.js'
import { accountEvents } from '../../auth/services/auth.service.js'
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
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI']).optional(),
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
        direction: z.enum(['asc', 'desc']).default('desc')
      })
      .parse(query)
    const where: Prisma.AccountWhereInput = {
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
    return {
      user: userView(user, actor),
      ratings,
      recentMatches: matches.map((m) => m.match),
      audit: audit.items
    }
  }
  async create(actor: Account, body: unknown) {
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
        password: z.string().min(10).max(128),
        role: z.enum(['PLAYER', 'MODERATOR']).default('PLAYER')
      })
      .parse(body)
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
      if (managed(a) || (a.id === actor.id && type !== 'profile'))
        throw new PublicError(
          403,
          'PROTECTED_ACCOUNT',
          'Tài khoản này được bảo vệ. Tài khoản từ env được quản lý qua cấu hình máy chủ.'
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
    if (result.revoke) accountEvents.emit('revoked', { accountId: id })
    return result.user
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
    const [
      registered,
      guests,
      banned,
      openReports,
      skins,
      newUsers,
      finishedMatches,
      abortedMatches,
      purchases,
      spent,
      prevUsers,
      prevMatches,
      prevPurchases,
      games,
      recentUsers,
      recentAudit
    ] = await Promise.all([
      this.db.account.count({ where: { isGuest: false } }),
      this.db.account.count({ where: { isGuest: true } }),
      this.db.account.count({ where: { bannedUntil: { gt: new Date() } } }),
      this.db.report.count({ where: { status: 'OPEN' } }),
      this.db.skinItem.count(),
      this.db.account.count({ where: { isGuest: false, createdAt: period } }),
      this.db.matchRecord.count({ where: { ...filter, status: 'FINISHED', endedAt: period } }),
      this.db.matchRecord.count({ where: { ...filter, status: 'ABORTED', endedAt: period } }),
      this.db.walletTransaction.count({ where: { kind: 'PURCHASE', createdAt: period } }),
      this.db.walletTransaction.aggregate({
        where: { kind: 'PURCHASE', createdAt: period },
        _sum: { amount: true }
      }),
      this.db.account.count({ where: { isGuest: false, createdAt: previous } }),
      this.db.matchRecord.count({ where: { ...filter, status: 'FINISHED', endedAt: previous } }),
      this.db.walletTransaction.count({ where: { kind: 'PURCHASE', createdAt: previous } }),
      this.db.matchRecord.groupBy({
        by: ['game'],
        where: { ...filter, status: 'FINISHED', endedAt: period },
        _count: true
      }),
      this.db.account.findMany({
        where: { isGuest: false },
        select,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 5
      }),
      this.audit({ pageSize: 5 }, actor)
    ])
    const sqlite = Boolean(process.env.VITEST || process.env.LOCAL_TEST_DATABASE)
    const day = (field: string) =>
      sqlite
        ? Prisma.raw(`strftime('%Y-%m-%d', "${field}"/1000, 'unixepoch', '+7 hours')`)
        : Prisma.raw(
            `to_char("${field}" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD')`
          )
    const bounds = (field: string) =>
      Prisma.sql`${Prisma.raw('"' + field + '"')} >= ${p.from} AND ${Prisma.raw('"' + field + '"')} < ${p.to}`
    type CountRow = { date: string; count: bigint | number }
    const [u, m, s] = await Promise.all([
      this.db.$queryRaw<CountRow[]>(
        Prisma.sql`SELECT ${day('createdAt')} AS date, COUNT(*) AS count FROM "Account" WHERE "isGuest" = ${false} AND ${bounds('createdAt')} GROUP BY 1`
      ),
      this.db.$queryRaw<CountRow[]>(
        Prisma.sql`SELECT ${day('endedAt')} AS date, COUNT(*) AS count FROM "MatchRecord" WHERE "status" = 'FINISHED' AND ${bounds('endedAt')} ${p.game ? (sqlite ? Prisma.sql`AND "game" = ${p.game}` : Prisma.sql`AND "game" = ${p.game}::"Game"`) : Prisma.empty} ${p.mode ? Prisma.sql`AND "mode" = ${p.mode}` : Prisma.empty} GROUP BY 1`
      ),
      this.db.$queryRaw<CountRow[]>(
        Prisma.sql`SELECT ${day('createdAt')} AS date, COUNT(*) AS count FROM "WalletTransaction" WHERE "kind" = 'PURCHASE' AND ${bounds('createdAt')} GROUP BY 1`
      )
    ])
    const map = (rows: CountRow[]) => new Map(rows.map((r) => [r.date, Number(r.count)])),
      um = map(u),
      mm = map(m),
      sm = map(s)
    const series = []
    for (let t = p.from.getTime(); t < p.to.getTime(); t += DAY) {
      const date = dateLabel(new Date(t))
      series.push({
        date,
        users: um.get(date) ?? 0,
        matches: mm.get(date) ?? 0,
        purchases: sm.get(date) ?? 0
      })
    }
    return {
      from: dateLabel(p.from),
      to: dateLabel(new Date(p.to.getTime() - DAY)),
      updatedAt: new Date(),
      totals: {
        registered,
        guests,
        banned,
        online: this.store ? onlineAccountIds().length : null,
        rooms: this.store ? this.store.allRooms().length : null,
        openReports,
        skins
      },
      period: {
        newUsers,
        finishedMatches,
        abortedMatches,
        purchases,
        spentCoins: -(spent._sum.amount ?? 0)
      },
      previous: { newUsers: prevUsers, finishedMatches: prevMatches, purchases: prevPurchases },
      series,
      games: games.map((g) => ({ game: g.game, count: g._count })),
      recentUsers: recentUsers.map((a) => userView(a, actor)),
      recentAudit: recentAudit.items
    }
  }
}
