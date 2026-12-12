import type { Account, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { errorSummary, logger, prismaErrorCode } from '../../../infrastructure/logger/logger.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import type { Accounts } from '../../auth/services/auth.service.js'
import { AdminManagementService } from './admin-management.service.js'

const BAN_ACTIONS = ['USER_BAN', 'BAN', 'UNBAN']
const MAX_SUGGESTED_DAYS = 365
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

/** BanAppeal is a new table; until its migration is deployed, appeal features report "unavailable" instead of 500. */
const tableMissing = (error: unknown) => prismaErrorCode(error) === 'P2021'
const unavailable = () =>
  new PublicError(503, 'APPEALS_UNAVAILABLE', 'Chức năng kháng cáo chưa sẵn sàng trên máy chủ này (chưa cập nhật cơ sở dữ liệu).')

type BanEntry = { at: Date; kind: 'BAN' | 'UNBAN'; days: number; reason: string | null; actorId: string; actorName: string }

/** Ban history from the audit log (no new data needed): every ban and unban with who, why and how long. */
export async function banHistory(db: PrismaClient, accountId: string): Promise<{ entries: BanEntry[]; suggestedDays: number }> {
  const logs = await db.auditLog.findMany({
    where: { targetId: accountId, action: { in: BAN_ACTIONS } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 50
  })
  const actors = await db.account.findMany({
    where: { id: { in: [...new Set(logs.map((l) => l.actorId))] } },
    select: { id: true, displayName: true }
  })
  const names = new Map(actors.map((a) => [a.id, a.displayName]))
  const entries = logs.map((l) => {
    const d = (l.details ?? {}) as { days?: unknown; reason?: unknown }
    const days = typeof d.days === 'number' ? d.days : l.action === 'BAN' ? 1 : 0
    return {
      at: l.createdAt,
      kind: (l.action === 'UNBAN' || days === 0 ? 'UNBAN' : 'BAN') as 'BAN' | 'UNBAN',
      days,
      reason: typeof d.reason === 'string' ? d.reason : null,
      actorId: l.actorId,
      actorName: names.get(l.actorId) ?? l.actorId
    }
  })
  // Escalation hint: double the most recent ban, capped at a year; 1 day for a first ban.
  const lastBan = entries.find((e) => e.kind === 'BAN')
  return { entries, suggestedDays: lastBan ? Math.min(MAX_SUGGESTED_DAYS, Math.max(1, lastBan.days * 2)) : 1 }
}

/** Shown to a banned player after a correct password: latest ban reason and the state of their appeal. */
export async function banStatus(db: PrismaClient, accountId: string, bannedUntil: Date) {
  const last = await db.auditLog.findFirst({
    where: { targetId: accountId, action: { in: BAN_ACTIONS } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })
  const reason = typeof (last?.details as { reason?: unknown } | null)?.reason === 'string' ? (last!.details as { reason: string }).reason : null
  let appeal: { status: string; note: string | null } | null = null
  let appealsAvailable = true
  try {
    const a = await db.banAppeal.findUnique({ where: { accountId_bannedUntil: { accountId, bannedUntil } } })
    appeal = a ? { status: a.status, note: a.status === 'PENDING' ? null : a.note } : null
  } catch (error) {
    if (!tableMissing(error)) throw error
    appealsAvailable = false
  }
  return { bannedUntil, reason, appeal, appealsAvailable }
}

export class AdminAppealsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly accounts: Accounts
  ) {}

  /** Public: a banned player (proven by their password) sends one appeal per ban. */
  async submit(body: unknown) {
    const i = z
      .strictObject({
        login: z.string().trim().min(1).max(254),
        password: z.string().min(1).max(72),
        text: z.string().trim().min(20, 'Hãy viết ít nhất 20 ký tự.').max(1000)
      })
      .parse(body)
    const account = await this.accounts.checkCredentials(i.login, i.password)
    if (!account) throw new PublicError(401, 'INVALID_CREDENTIALS', 'Thông tin đăng nhập không đúng.')
    if (!account.bannedUntil || account.bannedUntil.getTime() <= Date.now())
      throw new PublicError(400, 'NOT_BANNED', 'Tài khoản không bị khóa.')
    try {
      const appeal = await this.db.banAppeal.create({
        data: { accountId: account.id, bannedUntil: account.bannedUntil, text: i.text }
      })
      await this.db.auditLog.create({
        data: { actorId: account.id, action: 'BAN_APPEAL_CREATE', targetId: account.id, details: { appealId: appeal.id } }
      })
      return { status: appeal.status }
    } catch (error) {
      if (tableMissing(error)) throw unavailable()
      if (prismaErrorCode(error) === 'P2002')
        throw new PublicError(409, 'APPEAL_EXISTS', 'Bạn đã gửi kháng cáo cho lần khóa này.')
      throw error
    }
  }

  async list(query: unknown) {
    const i = pageQuery.extend({ status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED']).optional() }).strict().parse(query)
    try {
      const where = i.status ? { status: i.status } : {}
      const [rows, total] = await Promise.all([
        this.db.banAppeal.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (i.page - 1) * i.pageSize,
          take: i.pageSize
        }),
        this.db.banAppeal.count({ where })
      ])
      const people = await this.db.account.findMany({
        where: { id: { in: [...new Set(rows.flatMap((r) => [r.accountId, ...(r.reviewerId ? [r.reviewerId] : [])]))] } },
        select: { id: true, displayName: true, username: true, bannedUntil: true, role: true }
      })
      const byId = new Map(people.map((p) => [p.id, p]))
      return {
        items: rows.map((r) => ({
          ...r,
          account: byId.get(r.accountId) ?? null,
          reviewerName: r.reviewerId ? (byId.get(r.reviewerId)?.displayName ?? r.reviewerId) : null,
          stillBanned: Boolean(byId.get(r.accountId)?.bannedUntil && byId.get(r.accountId)!.bannedUntil!.getTime() > Date.now())
        })),
        total,
        page: i.page,
        pageSize: i.pageSize,
        pageCount: Math.ceil(total / i.pageSize),
        available: true
      }
    } catch (error) {
      if (tableMissing(error)) return { items: [], total: 0, page: i.page, pageSize: i.pageSize, pageCount: 0, available: false }
      throw error
    }
  }

  /** ADMIN or MODERATOR (moderators only for players). Accept = unban through the normal audited path. */
  async review(actor: Account, id: string, body: unknown) {
    const i = z
      .strictObject({ decision: z.enum(['ACCEPT', 'REJECT']), note: z.string().trim().min(3).max(300) })
      .parse(body)
    let appeal
    try {
      appeal = await this.db.banAppeal.findUnique({ where: { id } })
    } catch (error) {
      if (tableMissing(error)) throw unavailable()
      throw error
    }
    if (!appeal) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy kháng cáo.')
    const target = await this.db.account.findUnique({ where: { id: appeal.accountId }, select: { role: true } })
    if (actor.role !== 'ADMIN' && target?.role !== 'PLAYER')
      throw new PublicError(403, 'PROTECTED_ROLE', 'Điều hành viên chỉ xử lý kháng cáo của người chơi.')
    // Claim the appeal first so two staff members cannot both act on it.
    const claimed = await this.db.banAppeal.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: i.decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED', reviewerId: actor.id, note: i.note, reviewedAt: new Date() }
    })
    if (!claimed.count) throw new PublicError(409, 'ALREADY_REVIEWED', 'Kháng cáo này đã được xử lý.')
    if (i.decision === 'ACCEPT') {
      try {
        await new AdminManagementService(this.db).mutate(actor, appeal.accountId, 'ban', {
          days: 0,
          reason: 'Chấp nhận kháng cáo: ' + i.note
        })
      } catch (error) {
        await this.db.banAppeal.update({ where: { id }, data: { status: 'PENDING', reviewerId: null, note: null, reviewedAt: null } })
        throw error
      }
    }
    await this.db.auditLog.create({
      data: {
        actorId: actor.id,
        action: i.decision === 'ACCEPT' ? 'BAN_APPEAL_ACCEPT' : 'BAN_APPEAL_REJECT',
        targetId: appeal.accountId,
        details: { appealId: id, note: i.note }
      }
    })
    await this.db.notification
      .create({
        data: {
          accountId: appeal.accountId,
          text:
            i.decision === 'ACCEPT'
              ? 'Kháng cáo của bạn đã được chấp nhận, tài khoản đã được mở khóa.'
              : 'Kháng cáo của bạn bị từ chối: ' + i.note,
          payload: { kind: 'BAN_APPEAL', appealId: id }
        }
      })
      .catch((error) => logger.error('Appeal notification failed: ' + errorSummary(error)))
    return { ok: true, status: i.decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED' }
  }
}
