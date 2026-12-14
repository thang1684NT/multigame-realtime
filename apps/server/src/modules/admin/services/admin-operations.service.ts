import { Prisma, type Account, type PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { LobbyStore } from '../../rooms/services/room.service.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { requireAdmin, searchText } from '../../cosmetics/cosmetics.service.js'
import { accountEvents } from '../../auth/services/auth.service.js'
import { adminBus } from '../../../infrastructure/messaging/admin.bus.js'
import { remoteRooms, roomSummary, type RoomSummary } from './admin-rooms.js'
import { pageQuery } from '../../cosmetics/cosmetics.schemas.js'

export class AdminOperationsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly store?: LobbyStore
  ) {}
  /** Runtime rooms of this process plus, when Redis is configured, those published by other processes. */
  async rooms(query: unknown, code?: string) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).default(''),
        game: z.enum(['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']).optional()
      })
      .parse(query)
    const local: RoomSummary[] = (this.store?.allRooms() ?? []).map(roomSummary)
    const seen = new Set(local.map((r) => r.code))
    const all = [...local, ...(await remoteRooms()).filter((r) => !seen.has(r.code))]
    const rows = all
      .filter(
        (r) =>
          (!code || r.code === code) &&
          (!i.game || r.game === i.game) &&
          `${r.code} ${r.name}`.toLowerCase().includes(i.q.toLowerCase())
      )
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    if (code && !rows.length) throw new PublicError(404, 'NOT_FOUND', 'Phòng không còn hoạt động.')
    return {
      items: rows.slice((i.page - 1) * i.pageSize, i.page * i.pageSize),
      total: rows.length,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(rows.length / i.pageSize),
      available: Boolean(this.store),
      distributed: adminBus.distributed,
      updatedAt: new Date()
    }
  }
  /**
   * Kick a member (ADMIN, MODERATOR) or close a room (ADMIN only). The command goes through the admin bus
   * so the process that owns the room executes it; audit is written here, after validation.
   */
  async roomCommand(actor: Account, code: string, type: 'kick' | 'close', body: unknown) {
    if (type === 'close') requireAdmin(actor)
    const reason = z.string().trim().min(3).max(300)
    const i =
      type === 'kick'
        ? z.strictObject({ accountId: z.string().uuid(), reason }).parse(body)
        : { ...z.strictObject({ reason }).parse(body), accountId: undefined }
    const local = this.store?.getRoom(code)
    const known = local ? roomSummary(local) : (await remoteRooms()).find((r) => r.code === code)
    if (!known) throw new PublicError(404, 'NOT_FOUND', 'Phòng không còn hoạt động.')
    const member = i.accountId
      ? [...known.players.filter((p) => !p.isBot), ...(known.watchers ?? [])].find((p) => p.accountId === i.accountId)
      : undefined
    if (type === 'kick' && !member) throw new PublicError(404, 'NOT_FOUND', 'Người chơi không còn trong phòng.')
    if (type === 'kick' && i.accountId === actor.id)
      throw new PublicError(403, 'SELF_ACTION', 'Không thể tự mời mình ra khỏi phòng.')
    if (type === 'kick' && actor.role !== 'ADMIN') {
      // Moderators may only remove players, never staff (same rule as banning).
      const target = await this.db.account.findUnique({ where: { id: i.accountId! }, select: { role: true } })
      if (target && target.role !== 'PLAYER')
        throw new PublicError(403, 'PROTECTED_ROLE', 'Điều hành viên chỉ được mời người chơi ra khỏi phòng.')
    }
    await this.db.auditLog.create({
      data: {
        actorId: actor.id,
        action: type === 'kick' ? 'ROOM_KICK' : 'ROOM_CLOSE',
        targetId: i.accountId ?? null,
        details: { code, room: known.name, reason: i.reason, ...(member ? { nickname: member.nickname } : {}) }
      }
    })
    await adminBus.publish(
      type === 'kick'
        ? { type: 'room:kick', code, accountId: i.accountId!, reason: i.reason }
        : { type: 'room:close', code, reason: i.reason }
    )
    return { ok: true, remote: !local }
  }
  async matches(query: unknown) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).optional(),
        game: z.enum(['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']).optional(),
        mode: z.enum(['CASUAL', 'RANKED']).optional(),
        status: z.enum(['IN_GAME', 'FINISHED', 'ABORTED']).optional(),
        accountId: z.string().uuid().optional()
      })
      .parse(query)
    const where: Prisma.MatchRecordWhereInput = {
      ...(i.q
        ? {
            OR: [
              { roomCode: searchText(i.q) },
              { id: searchText(i.q) },
              { memberships: { some: { account: { displayName: searchText(i.q) } } } }
            ]
          }
        : {}),
      ...(i.game ? { game: i.game } : {}),
      ...(i.mode ? { mode: i.mode } : {}),
      ...(i.status ? { status: i.status } : {}),
      ...(i.accountId ? { memberships: { some: { accountId: i.accountId } } } : {})
    }
    const [items, total] = await Promise.all([
      this.db.matchRecord.findMany({
        where,
        select: {
          id: true,
          roomCode: true,
          game: true,
          mode: true,
          status: true,
          participants: true,
          result: true,
          startedAt: true,
          endedAt: true
        },
        orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
        skip: (i.page - 1) * i.pageSize,
        take: i.pageSize
      }),
      this.db.matchRecord.count({ where })
    ])
    return {
      items,
      total,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(total / i.pageSize)
    }
  }
  async match(id: string) {
    const match = await this.db.matchRecord.findUnique({ where: { id } })
    if (!match) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.')
    // Answers and unfinished game snapshots must never escape into the admin UI.
    const { finalState, actions, ...summary } = match
    const ratings = await this.db.ratingChange.findMany({
      where: { matchId: id },
      select: { accountId: true, before: true, after: true, formula: true }
    })
    const config =
      match.config && typeof match.config === 'object' && !Array.isArray(match.config)
        ? Object.fromEntries(
            Object.entries(match.config).filter(([key]) =>
              [
                'timeSeconds',
                'increment',
                'turnSeconds',
                'rounds',
                'roundSeconds',
                'pictionaryLaps',
                'pictionaryLevel',
                'mode',
                'allowUndo'
              ].includes(key)
            )
          )
        : {}
    return {
      ...summary,
      config: match.status === 'IN_GAME' ? {} : config,
      result: match.status === 'IN_GAME' ? null : match.result,
      finalState: match.status === 'IN_GAME' ? null : finalState,
      actions: match.status === 'IN_GAME' ? [] : actions,
      ratings
    }
  }
  async reports(query: unknown) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).optional(),
        status: z.enum(['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED']).optional(),
        targetId: z.string().uuid().optional()
      })
      .parse(query)
    const where: Prisma.ReportWhereInput = {
      ...(i.q ? { OR: [{ reason: searchText(i.q) }, { roomCode: searchText(i.q) }] } : {}),
      ...(i.status ? { status: i.status } : {}),
      ...(i.targetId ? { targetId: i.targetId } : {})
    }
    const [rows, total] = await Promise.all([
      this.db.report.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (i.page - 1) * i.pageSize,
        take: i.pageSize
      }),
      this.db.report.count({ where })
    ])
    const names = new Map(
      (
        await this.db.account.findMany({
          where: {
            id: { in: rows.flatMap((r) => [r.reporterId, ...(r.targetId ? [r.targetId] : [])]) }
          },
          select: { id: true, displayName: true }
        })
      ).map((a) => [a.id, a.displayName])
    )
    const messageIds = rows.flatMap((r) => (r.messageId ? [r.messageId] : []))
    const messages = new Map(
      (messageIds.length
        ? await this.db.chatMessage.findMany({
            where: { id: { in: messageIds } },
            select: { id: true, text: true, nickname: true, sentAt: true, deletedAt: true }
          })
        : []
      ).map((m) => [m.id, { text: m.text, nickname: m.nickname, sentAt: m.sentAt, hidden: Boolean(m.deletedAt) }])
    )
    return {
      items: rows.map((r) => ({
        ...r,
        reporterName: names.get(r.reporterId) ?? r.reporterId,
        targetName: r.targetId ? (names.get(r.targetId) ?? r.targetId) : null,
        message: r.messageId ? (messages.get(r.messageId) ?? null) : null
      })),
      total,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(total / i.pageSize)
    }
  }
  async review(actor: Account, id: string, body: unknown) {
    const i = z
      .strictObject({
        status: z.enum(['REVIEWED', 'ACTIONED', 'DISMISSED']),
        expectedStatus: z.enum(['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED']),
        resolution: z.string().trim().min(3).max(500)
      })
      .parse(body)
    return serialTransaction(this.db, async (tx) => {
      const old = await tx.report.findUnique({ where: { id } })
      if (!old) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo.')
      if (old.status !== i.expectedStatus)
        throw new PublicError(
          409,
          'REPORT_CHANGED',
          'Báo cáo đã được người khác cập nhật. Tải lại trước khi xử lý.'
        )
      if ((old.status !== 'OPEN' && old.status !== 'REVIEWED') || old.status === i.status)
        throw new PublicError(
          409,
          'REPORT_CLOSED',
          'Báo cáo đã đóng hoặc trạng thái không thay đổi.'
        )
      const result = await tx.report.update({
        where: { id },
        data: { status: i.status, resolution: i.resolution, reviewerId: actor.id }
      })
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'REPORT_REVIEW',
          targetId: id,
          details: { before: old.status, after: i.status, reason: i.resolution }
        }
      })
      return result
    })
  }
  /** Hides one chat message. A reason is mandatory; from a report the message must be the reported one. */
  async hideMessage(actor: Account, messageId: string, body: unknown) {
    const i = z
      .strictObject({ reason: z.string().trim().min(3).max(300), reportId: z.string().uuid().optional() })
      .parse(body)
    const result = await serialTransaction(this.db, async (tx) => {
      const message = await tx.chatMessage.findUnique({ where: { id: messageId } })
      if (!message) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.')
      if (i.reportId) {
        const report = await tx.report.findUnique({ where: { id: i.reportId } })
        if (!report) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo.')
        if (report.messageId !== message.id)
          throw new PublicError(400, 'MESSAGE_NOT_IN_REPORT', 'Tin nhắn không thuộc báo cáo này.')
      }
      const changed = await tx.chatMessage.updateMany({
        where: { id: message.id, deletedAt: null },
        data: { deletedAt: new Date() }
      })
      if (changed.count)
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'HIDE_CHAT',
            targetId: message.id,
            details: { reason: i.reason, ...(i.reportId ? { reportId: i.reportId } : {}) }
          }
        })
      return { changed: changed.count > 0, roomId: message.roomId }
    })
    if (result.changed) accountEvents.emit('chat-hidden', { id: messageId, roomId: result.roomId })
    return { ok: true, alreadyHidden: !result.changed }
  }
  async seasons() {
    return this.db.season.findMany({ orderBy: { startsAt: 'desc' } })
  }
  async saveSeason(actor: Account, body: unknown, id?: string) {
    requireAdmin(actor)
    const i = z
      .strictObject({
        name: z.string().trim().min(3).max(80),
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime()
      })
      .parse(body)
    if (i.endsAt <= i.startsAt)
      throw new PublicError(400, 'DATE_RANGE', 'Ngày kết thúc phải sau ngày bắt đầu.')
    return serialTransaction(this.db, async (tx) => {
      const old = id ? await tx.season.findUnique({ where: { id } }) : null
      if (id && !old) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy mùa giải.')
      if (old && old.endsAt < new Date())
        throw new PublicError(409, 'SEASON_ENDED', 'Mùa đã kết thúc chỉ được xem.')
      if (
        await tx.season.count({
          where: {
            ...(id ? { id: { not: id } } : {}),
            startsAt: { lt: new Date(i.endsAt) },
            endsAt: { gt: new Date(i.startsAt) }
          }
        })
      )
        throw new PublicError(409, 'SEASON_OVERLAP', 'Khoảng thời gian trùng mùa khác.')
      const data = { name: i.name, startsAt: new Date(i.startsAt), endsAt: new Date(i.endsAt) }
      const result = id
        ? await tx.season.update({ where: { id }, data })
        : await tx.season.create({ data })
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: old ? 'SEASON_UPDATE' : 'SEASON_CREATE',
          targetId: result.id,
          details: { ...i }
        }
      })
      return result
    })
  }
  async config() {
    return this.db.platformConfig.findMany({
      where: {
        OR: [
          { key: 'enabledGames' },
          { key: 'chatBlockedWords' },
          { key: { startsWith: 'words:' } }
        ]
      },
      orderBy: { key: 'asc' }
    })
  }
}
