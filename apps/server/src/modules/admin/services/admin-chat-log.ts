import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { PublicError } from '../../../shared/errors/public.error.js'

const query = z
  .strictObject({
    roomCode: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/).optional(),
    matchId: z.string().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50)
  })
  .refine((v) => Boolean(v.roomCode) !== Boolean(v.matchId), { message: 'Chọn mã phòng hoặc trận đấu.' })

/**
 * Read-only chat log for staff handling reports (ADMIN and MODERATOR). Room codes are reused over time, so a match
 * narrows the log to its own room and time window. Hidden messages are included and flagged; sender socket ids are
 * never returned.
 */
export async function chatLog(db: PrismaClient, input: unknown) {
  const i = query.parse(input)
  let roomCode = i.roomCode
  let window: { gte: Date; lte?: Date } | undefined
  let match: { id: string; game: string; startedAt: Date; endedAt: Date | null } | null = null
  if (i.matchId) {
    const m = await db.matchRecord.findUnique({
      where: { id: i.matchId },
      select: { id: true, roomCode: true, game: true, startedAt: true, endedAt: true }
    })
    if (!m) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.')
    roomCode = m.roomCode
    match = { id: m.id, game: m.game, startedAt: m.startedAt, endedAt: m.endedAt }
    window = { gte: m.startedAt, ...(m.endedAt ? { lte: m.endedAt } : {}) }
  }
  const rooms = await db.liveRoom.findMany({
    where: { code: roomCode!, ...(window?.lte ? { createdAt: { lte: window.lte } } : {}) },
    select: { id: true, name: true, game: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 50
  })
  const where: Prisma.ChatMessageWhereInput = {
    roomId: { in: rooms.map((r) => r.id) },
    ...(window ? { sentAt: window } : {}),
    ...(i.q ? { OR: [{ text: { contains: i.q } }, { nickname: { contains: i.q } }] } : {})
  }
  const [rows, total] = rooms.length
    ? await Promise.all([
        db.chatMessage.findMany({
          where,
          orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
          skip: (i.page - 1) * i.pageSize,
          take: i.pageSize,
          select: { id: true, roomId: true, nickname: true, text: true, kind: true, sentAt: true, deletedAt: true }
        }),
        db.chatMessage.count({ where })
      ])
    : [[], 0]
  return {
    roomCode,
    match,
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, game: r.game, createdAt: r.createdAt })),
    items: rows.map(({ deletedAt, ...m }) => ({ ...m, hidden: Boolean(deletedAt) })),
    total,
    page: i.page,
    pageSize: i.pageSize,
    pageCount: Math.ceil(total / i.pageSize)
  }
}
