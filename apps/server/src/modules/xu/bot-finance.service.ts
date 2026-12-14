import type { Account, Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { serialTransaction } from '../../shared/database/transaction.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { pageQuery } from '../cosmetics/cosmetics.schemas.js'

type Tx = Prisma.TransactionClient
export const BOT_FINANCE_LIMITS_KEY = 'xu.botFinanceLimits'
const limitsAction = 'XU_BOT_LIMITS_UPDATE'
const limit = z.number().int().min(0).max(2_000_000_000)
const limitsSchema = z.strictObject({
  maxStake: limit.max(10_000_000), maxConcurrent: limit, maxHeld: limit, dailyFundingCap: limit
})
export type BotFinanceLimits = z.infer<typeof limitsSchema>
const unlimited: BotFinanceLimits = { maxStake: 0, maxConcurrent: 0, maxHeld: 0, dailyFundingCap: 0 }

export function botFinanceLimitsFromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): BotFinanceLimits {
  const row = rows.find(item => item.key === BOT_FINANCE_LIMITS_KEY)
  if (!row) return { ...unlimited }
  const parsed = limitsSchema.partial().safeParse(row.value)
  if (!parsed.success) throw new PublicError(503, 'BOT_LIMITS_INVALID', 'Cấu hình giới hạn Xu của bot không hợp lệ.')
  return { ...unlimited, ...parsed.data }
}

export async function getBotFinanceLimits(db: Pick<Tx, 'platformConfig'>): Promise<BotFinanceLimits> {
  const row = await db.platformConfig.findUnique({ where: { key: BOT_FINANCE_LIMITS_KEY } })
  return botFinanceLimitsFromRows(row ? [row] : [])
}

export async function updateBotFinanceLimits(db: PrismaClient | Tx, actor: Account, body: unknown) {
  if (actor.role !== 'ADMIN') throw new PublicError(403, 'ADMIN_REQUIRED', 'Chỉ quản trị viên được thay đổi giới hạn Xu của bot.')
  const after = limitsSchema.parse(body)
  return serialTransaction(db, async tx => {
    const before = await getBotFinanceLimits(tx)
    await tx.platformConfig.upsert({
      where: { key: BOT_FINANCE_LIMITS_KEY }, create: { key: BOT_FINANCE_LIMITS_KEY, value: after }, update: { value: after }
    })
    await tx.auditLog.create({
      data: { actorId: actor.id, action: limitsAction, targetId: BOT_FINANCE_LIMITS_KEY, details: { before, after } }
    })
    return after
  })
}

const funding = { kind: 'BOT_STAKE_FUND' }
const botStake = { systemEntries: { some: funding } }
// Only fees on a system-funded stake belong to bots. Direct bot entries survive a deleted match link.
const botLedger: Prisma.SystemXuLedgerWhereInput = {
  OR: [
    { kind: { in: ['BOT_STAKE_FUND', 'BOT_STAKE_REFUND', 'BOT_POT_INCOME'] } },
    { kind: 'RAKE_INCOME', matchStake: botStake }
  ]
}

async function activeFunding(db: Tx) {
  const rows = await db.systemXuLedger.aggregate({
    where: { ...funding, matchStake: { status: { in: ['PENDING', 'HELD'] } } },
    _count: true, _sum: { amount: true }
  })
  return { concurrent: rows._count, held: -(rows._sum.amount ?? 0) }
}

// Gross outflow since midnight in Vietnam (UTC+7). Refunds do not replenish the daily budget.
async function dailyFunding(db: Tx, now: Date) {
  const day = 86_400_000, offset = 7 * 3_600_000
  const start = Math.floor((now.getTime() + offset) / day) * day - offset
  const rows = await db.systemXuLedger.aggregate({
    where: { ...funding, createdAt: { gte: new Date(start), lt: new Date(start + day) } }, _sum: { amount: true }
  })
  return -(rows._sum.amount ?? 0)
}

/** Called once per new funding entry inside the serializable escrow transaction. */
export async function checkBotFunding(tx: Tx, stake: number, now: Date) {
  const limits = await getBotFinanceLimits(tx)
  if (limits.maxStake && stake > limits.maxStake)
    throw new PublicError(409, 'BOT_STAKE_LIMIT', 'Mức cược vượt giới hạn Xu mỗi trận của bot.')
  if (limits.maxConcurrent || limits.maxHeld) {
    const { concurrent, held } = await activeFunding(tx)
    if (limits.maxConcurrent && concurrent >= limits.maxConcurrent)
      throw new PublicError(409, 'BOT_CONCURRENT_LIMIT', 'Đã đạt giới hạn số trận cược với bot cùng lúc.')
    if (limits.maxHeld && held + stake > limits.maxHeld)
      throw new PublicError(409, 'BOT_HELD_LIMIT', 'Lượt cược vượt giới hạn Xu đang giữ cho bot.')
  }
  if (limits.dailyFundingCap && (await dailyFunding(tx, now)) + stake > limits.dailyFundingCap)
    throw new PublicError(409, 'BOT_DAILY_LIMIT', 'Lượt cược vượt hạn mức cấp Xu cho bot hôm nay.')
}

export async function botFinanceSummary(db: PrismaClient | Tx) {
  return serialTransaction(db, async tx => {
    const limits = await getBotFinanceLimits(tx)
    const { concurrent, held } = await activeFunding(tx)
    const fundedToday = await dailyFunding(tx, new Date())
    const entries = await tx.systemXuLedger.groupBy({
      by: ['kind'], where: botLedger, _sum: { amount: true }, _count: true
    })
    const playerWins = await tx.xuTransaction.aggregate({
      where: { kind: 'STAKE_WIN', matchStake: botStake }, _sum: { amount: true }, _count: true
    })
    const amount = (kind: string) => entries.find(row => row.kind === kind)?._sum.amount ?? 0
    const funded = -amount('BOT_STAKE_FUND'), refunded = amount('BOT_STAKE_REFUND')
    const potIncome = amount('BOT_POT_INCOME'), rake = amount('RAKE_INCOME')
    return {
      limits, concurrent, held, fundedToday, funded, refunded, potIncome, rake,
      botWins: entries.find(row => row.kind === 'BOT_POT_INCOME')?._count ?? 0,
      playerWins: playerWins._count, playerPayout: playerWins._sum.amount ?? 0,
      // Active holds are still escrowed, not realized losses.
      realizedNet: potIncome + rake + refunded - funded + held
    }
  })
}

const orderBy = [{ createdAt: 'desc' }, { id: 'asc' }] as const
export async function botFinanceHistory(db: Tx, query: unknown) {
  const { page, pageSize } = pageQuery.strict().parse(query)
  const [items, total] = await Promise.all([
    db.systemXuLedger.findMany({
      where: botLedger, orderBy: [...orderBy], skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, createdAt: true, kind: true, amount: true, balanceAfter: true, reason: true,
        matchStake: { select: { roomCode: true, game: true, playerA: { select: { displayName: true } } } }
      }
    }),
    db.systemXuLedger.count({ where: botLedger })
  ])
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) }
}

const limitChange = z.object({ before: limitsSchema, after: limitsSchema })
const roomBatch = z.object({ rooms: z.array(z.object({ code: z.string() })) })

export async function botAdminActivity(db: Tx, query: unknown) {
  const { page, pageSize } = pageQuery.strict().parse(query)
  const where = { OR: [{ action: { startsWith: 'VIRTUAL_' } }, { action: limitsAction }] }
  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where, orderBy: [...orderBy], skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, createdAt: true, actorId: true, action: true, targetId: true, details: true }
    }),
    db.auditLog.count({ where })
  ])
  const actors = await db.account.findMany({
    where: { id: { in: [...new Set(logs.map(row => row.actorId))] } }, select: { id: true, displayName: true }
  })
  const names = new Map(actors.map(actor => [actor.id, actor.displayName]))
  const items = logs.map(({ actorId, details, ...row }) => {
    const change = row.action === limitsAction && limitChange.safeParse(details)
    const batch = roomBatch.safeParse(details)
    return {
      ...row, actor: names.get(actorId) ?? actorId, limits: change && change.success ? change.data : null,
      rooms: batch.success ? batch.data.rooms.map(room => room.code) : []
    }
  })
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) }
}
