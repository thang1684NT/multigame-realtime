import { Prisma, type Account, type PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { LobbyStore } from '../../rooms/services/room.service.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { requireAdmin, searchText } from '../../cosmetics/cosmetics.service.js'
import { pageQuery } from '../../cosmetics/cosmetics.schemas.js'

export class AdminOperationsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly store?: LobbyStore
  ) {}
  rooms(query: unknown, code?: string) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).default(''),
        game: z.enum(['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI']).optional()
      })
      .parse(query)
    const rows = (this.store?.allRooms() ?? [])
      .filter(
        (r) =>
          (!code || r.code === code) &&
          (!i.game || r.game === i.game) &&
          `${r.code} ${r.name}`.toLowerCase().includes(i.q.toLowerCase())
      )
      .map((r) => ({
        code: r.code,
        name: r.name,
        game: r.game,
        mode: r.settings?.mode ?? 'CASUAL',
        status: r.status,
        createdAt: r.createdAt,
        host: r.players.find((p) => p.socketId === r.hostSocketId)?.nickname ?? '—',
        matchId: r.matchId,
        players: r.players.map((p) => ({
          accountId: p.accountId,
          nickname: p.nickname,
          connected: p.connected !== false,
          isBot: Boolean(p.isBot)
        })),
        spectators: r.spectators?.length ?? 0
      }))
    if (code && !rows.length) throw new PublicError(404, 'NOT_FOUND', 'Phòng không còn hoạt động.')
    return {
      items: rows.slice((i.page - 1) * i.pageSize, i.page * i.pageSize),
      total: rows.length,
      page: i.page,
      pageSize: i.pageSize,
      pageCount: Math.ceil(rows.length / i.pageSize),
      available: Boolean(this.store),
      updatedAt: new Date()
    }
  }
  async matches(query: unknown) {
    const i = pageQuery
      .extend({
        q: z.string().trim().max(80).optional(),
        game: z.enum(['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI']).optional(),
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
    return {
      items: rows.map((r) => ({
        ...r,
        reporterName: names.get(r.reporterId) ?? r.reporterId,
        targetName: r.targetId ? (names.get(r.targetId) ?? r.targetId) : null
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
