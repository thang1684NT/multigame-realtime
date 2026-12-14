import type { GameKey } from '@multigame/contracts'
import type { PrismaClient } from '@prisma/client'
import { PublicError } from '../../../shared/errors/public.error.js'

export async function matchHistory(
  prisma: PrismaClient,
  accountId: string,
  before?: string,
  limit = 20,
  filters: { game?: GameKey; mode?: 'CASUAL' | 'RANKED' } = {}
) {
  const scope = {
    memberships: { some: { accountId } },
    endedAt: { not: null },
    ...(filters.game && { game: filters.game }),
    ...(filters.mode && { mode: filters.mode })
  }
  const cursor = before
    ? await prisma.matchRecord.findFirst({
        where: { id: before, ...scope },
        select: { id: true, endedAt: true }
      })
    : null
  if (before && !cursor) throw new PublicError(400, 'INVALID_CURSOR', 'Mốc lịch sử không hợp lệ.')
  const rows = await prisma.matchRecord.findMany({
    where: {
      ...scope,
      ...(cursor
        ? {
            OR: [
              { endedAt: { lt: cursor.endedAt! } },
              { endedAt: cursor.endedAt!, id: { lt: cursor.id } }
            ]
          }
        : {})
    },
    orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: {
      id: true,
      roomCode: true,
      status: true,
      game: true,
      xiangqiVariant: true,
      mode: true,
      participants: true,
      result: true,
      startedAt: true,
      endedAt: true
    }
  })
  const items = rows.slice(0, limit)
  return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null }
}
