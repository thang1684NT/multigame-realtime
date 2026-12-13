import type { Account, Game, Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { pageQuery } from '../cosmetics/cosmetics.schemas.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'

export {
  XU_PER_VANG, XU_NEWBIE_GRANT, XU_DAILY_GRANT, XU_MIN_STAKE, XU_MAX_STAKE,
  XU_STAKE_PRESETS, XU_DEFAULT_STAKE, XU_RAKE_BPS
} from './xu.constants.js'
import {
  XU_PER_VANG, XU_NEWBIE_GRANT, XU_DAILY_GRANT, XU_MIN_STAKE, XU_MAX_STAKE, XU_RAKE_BPS
} from './xu.constants.js'
const XU_BALANCE_CAP = 2000000000

type Tx = Prisma.TransactionClient

/** Creates the Xu wallet on first touch and grants the one-time newbie 1000 Xu. */
export async function ensureXuWallet(tx: Tx, accountId: string) {
  const existing = await tx.xuWallet.findUnique({ where: { accountId } })
  if (existing) return existing
  const wallet = await tx.xuWallet.create({ data: { accountId, balance: XU_NEWBIE_GRANT } })
  await tx.xuTransaction.create({
    data: {
      accountId, amount: XU_NEWBIE_GRANT, balanceAfter: XU_NEWBIE_GRANT, kind: 'NEWBIE_GRANT',
      reason: 'Quà tân thủ vào game', idempotencyKey: `xu:newbie:${accountId}`
    }
  })
  return wallet
}

async function creditXu(tx: Tx, accountId: string, amount: number, kind: string, reason: string, idempotencyKey: string, matchStakeId?: string) {
  await ensureXuWallet(tx, accountId)
  const changed = await tx.xuWallet.updateMany({
    where: { accountId, balance: { lte: XU_BALANCE_CAP - amount } },
    data: { balance: { increment: amount } }
  })
  if (!changed.count) throw new PublicError(409, 'INVALID_BALANCE', 'Số Xu sau thao tác không hợp lệ.')
  const wallet = await tx.xuWallet.findUniqueOrThrow({ where: { accountId } })
  await tx.xuTransaction.create({ data: { accountId, amount, balanceAfter: wallet.balance, kind, reason, idempotencyKey, ...(matchStakeId ? { matchStakeId } : {}) } })
  return wallet
}

/** Returns null when the available balance cannot cover the debit. */
async function debitXu(tx: Tx, accountId: string, amount: number, kind: string, reason: string, idempotencyKey: string, matchStakeId?: string) {
  await ensureXuWallet(tx, accountId)
  const changed = await tx.xuWallet.updateMany({
    where: { accountId, balance: { gte: amount } },
    data: { balance: { decrement: amount } }
  })
  if (!changed.count) return null
  const wallet = await tx.xuWallet.findUniqueOrThrow({ where: { accountId } })
  await tx.xuTransaction.create({ data: { accountId, amount: -amount, balanceAfter: wallet.balance, kind, reason, idempotencyKey, ...(matchStakeId ? { matchStakeId } : {}) } })
  return wallet
}

export function vietnamDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export class XuService {
  constructor(private readonly db: PrismaClient) {}

  async walletView(accountId: string) {
    return serialTransaction(this.db, async tx => {
      const wallet = await ensureXuWallet(tx, accountId)
      const active = await tx.matchStake.findMany({
        where: { status: { in: ['PENDING', 'HELD'] }, OR: [{ playerAId: accountId }, { playerBId: accountId }] },
        select: { id: true, stake: true, status: true }
      })
      let held = 0
      for (const stake of active) {
        if (stake.status === 'HELD') held += stake.stake
        else {
          const hold = await tx.xuTransaction.findFirst({
            where: { matchStakeId: stake.id, accountId, kind: 'STAKE_HOLD' }, select: { id: true }
          })
          if (hold) held += stake.stake
        }
      }
      return { balance: wallet.balance, held, xuPerVang: XU_PER_VANG, newbieGrant: XU_NEWBIE_GRANT, dailyGrant: XU_DAILY_GRANT }
    })
  }

  async ledger(accountId: string, query: unknown) {
    const { page, pageSize } = pageQuery.parse(query)
    const [items, total] = await Promise.all([
      this.db.xuTransaction.findMany({ where: { accountId }, select: { id: true, amount: true, balanceAfter: true, kind: true, reason: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.xuTransaction.count({ where: { accountId } })
    ])
    return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) }
  }

  /** 1 Vang -> 1000 Xu, one-way. Idempotent per requestId. */
  async exchange(account: Account, body: unknown) {
    if (account.isGuest) throw new PublicError(403, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ tài khoản đã đăng ký mới đổi được Vàng sang Xu.')
    const input = z.strictObject({
      amountVang: z.number().int().min(1).max(100000),
      requestId: z.string().uuid()
    }).parse(body)
    const xuAmount = input.amountVang * XU_PER_VANG
    const key = `xu:exchange:${account.id}:${input.requestId}`
    return serialTransaction(this.db, async tx => {
      const previous = await tx.xuTransaction.findUnique({ where: { idempotencyKey: key } })
      if (previous) {
        return {
          replayed: true, exchangedVang: input.amountVang, creditedXu: xuAmount,
          balance: (await tx.wallet.findUnique({ where: { accountId: account.id } }))?.balance ?? 0,
          xuBalance: (await tx.xuWallet.findUnique({ where: { accountId: account.id } }))?.balance ?? 0
        }
      }
      await tx.wallet.upsert({ where: { accountId: account.id }, create: { accountId: account.id }, update: {} })
      const paid = await tx.wallet.updateMany({
        where: { accountId: account.id, balance: { gte: input.amountVang } },
        data: { balance: { decrement: input.amountVang } }
      })
      if (!paid.count) throw new PublicError(409, 'INSUFFICIENT_VANG', 'Bạn chưa đủ Vàng để đổi sang Xu.')
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { accountId: account.id } })
      await tx.walletTransaction.create({
        data: {
          accountId: account.id, amount: -input.amountVang, balanceAfter: wallet.balance, kind: 'EXCHANGE_TO_XU',
          reason: `Đổi ${input.amountVang} Vàng sang ${xuAmount} Xu`, idempotencyKey: key
        }
      })
      const xuWallet = await creditXu(tx, account.id, xuAmount, 'EXCHANGE_IN', `Đổi ${input.amountVang} Vàng sang ${xuAmount} Xu`, key)
      return { replayed: false, exchangedVang: input.amountVang, creditedXu: xuAmount, balance: wallet.balance, xuBalance: xuWallet.balance }
    })
  }

  /** +1000 Xu once per Vietnam calendar day, registered accounts only. */
  async claimDaily(account: Account) {
    if (account.isGuest) throw new PublicError(403, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ tài khoản đã đăng ký mới điểm danh nhận Xu.')
    const key = `xu:daily:${account.id}:${vietnamDateKey()}`
    return serialTransaction(this.db, async tx => {
      await ensureXuWallet(tx, account.id)
      const previous = await tx.xuTransaction.findFirst({ where: { idempotencyKey: key } })
      if (previous) {
        return { alreadyClaimed: true, credited: 0, xuBalance: (await tx.xuWallet.findUniqueOrThrow({ where: { accountId: account.id } })).balance }
      }
      const wallet = await creditXu(tx, account.id, XU_DAILY_GRANT, 'DAILY_GRANT', 'Điểm danh hằng ngày', key)
      return { alreadyClaimed: false, credited: XU_DAILY_GRANT, xuBalance: wallet.balance }
    })
  }

  async adjustXu(actor: Account, accountId: string, body: unknown) {
    requireAdmin(actor)
    const input = z.strictObject({
      amount: z.number().int().min(-100000000).max(100000000).refine(value => value !== 0),
      reason: z.string().trim().min(3).max(300),
      requestId: z.string().uuid()
    }).parse(body)
    const key = `xu:admin:${actor.id}:${input.requestId}`
    return serialTransaction(this.db, async tx => {
      const previous = await tx.xuTransaction.findUnique({ where: { idempotencyKey: key } })
      if (previous) {
        if (previous.accountId !== accountId || previous.amount !== input.amount || previous.reason !== input.reason)
          throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
        return { xuBalance: (await tx.xuWallet.findUnique({ where: { accountId } }))?.balance ?? 0, replayed: true }
      }
      const account = await tx.account.findUnique({ where: { id: accountId } })
      if (!account || account.isGuest) throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ điều chỉnh Xu cho tài khoản đã đăng ký.')
      await ensureXuWallet(tx, accountId)
      if (input.amount > 0) {
        const wallet = await creditXu(tx, accountId, input.amount, 'ADMIN_ADJUSTMENT', input.reason, key)
        await tx.auditLog.create({ data: { actorId: actor.id, action: 'XU_ADJUST', targetId: accountId, details: { amount: input.amount, reason: input.reason, balanceAfter: wallet.balance } } })
        return { xuBalance: wallet.balance, replayed: false }
      }
      const wallet = await debitXu(tx, accountId, -input.amount, 'ADMIN_ADJUSTMENT', input.reason, key)
      if (!wallet) throw new PublicError(409, 'INVALID_BALANCE', 'Số Xu sau điều chỉnh không hợp lệ.')
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'XU_ADJUST', targetId: accountId, details: { amount: input.amount, reason: input.reason, balanceAfter: wallet.balance } } })
      return { xuBalance: wallet.balance, replayed: false }
    })
  }

  /**
   * Escrows this player's stake. Creates/reuses the room's pending MatchStake;
   * when both players have held, the stake becomes HELD and may start the match.
   */
  async acceptStake(input: { roomCode: string; game: Game; stake: number; playerIds: [string, string]; actorId: string }) {
    if (!Number.isInteger(input.stake) || input.stake < XU_MIN_STAKE || input.stake > XU_MAX_STAKE)
      throw new PublicError(400, 'INVALID_STAKE', `Mức đặt Xu phải từ ${XU_MIN_STAKE} đến ${XU_MAX_STAKE} Xu.`)
    if (input.playerIds[0] === input.playerIds[1] || !input.playerIds.includes(input.actorId))
      throw new PublicError(400, 'STAKE_PLAYERS', 'Đặt cược cần đúng 2 người chơi khác nhau trong phòng.')
    return serialTransaction(this.db, async tx => {
      let stake = await tx.matchStake.findFirst({
        where: { roomCode: input.roomCode, status: { in: ['PENDING', 'HELD'] } },
        orderBy: { createdAt: 'desc' }
      })
      if (stake) {
        const samePair = new Set([stake.playerAId, stake.playerBId])
        if (stake.stake !== input.stake || !input.playerIds.every(id => samePair.has(id)))
          throw new PublicError(409, 'STAKE_CHANGED', 'Mức Xu của trận đã thay đổi. Hãy hủy lượt đặt cũ rồi đặt lại.')
      } else {
        stake = await tx.matchStake.create({
          data: {
            roomCode: input.roomCode, game: input.game, stake: input.stake, rakeBps: XU_RAKE_BPS,
            playerAId: input.playerIds[0], playerBId: input.playerIds[1]
          }
        })
      }
      const holdKey = `stake:${stake.id}:hold:${input.actorId}`
      const already = await tx.xuTransaction.findUnique({ where: { idempotencyKey: holdKey } })
      if (!already) {
        const wallet = await debitXu(tx, input.actorId, stake.stake, 'STAKE_HOLD', `Đặt ${stake.stake} Xu cho trận ${input.game}`, holdKey, stake.id)
        if (!wallet) throw new PublicError(409, 'INSUFFICIENT_XU', `Bạn chưa đủ Xu để đặt ${stake.stake} Xu. Hãy điểm danh hoặc đổi từ Vàng.`)
      }
      const holds = await tx.xuTransaction.count({ where: { matchStakeId: stake.id, kind: 'STAKE_HOLD' } })
      let status = stake.status
      if (holds >= 2 && status === 'PENDING') {
        await tx.matchStake.update({ where: { id: stake.id }, data: { status: 'HELD' } })
        status = 'HELD'
      }
      const accepted = await tx.xuTransaction.findMany({ where: { matchStakeId: stake.id, kind: 'STAKE_HOLD' }, select: { accountId: true } })
      return { stakeId: stake.id, status, stake: stake.stake, acceptedAccountIds: accepted.map(entry => entry.accountId) }
    })
  }

  /** Refunds every held side of a pre-match stake and marks it CANCELLED. */
  async cancelStake(stakeId: string) {
    return serialTransaction(this.db, async tx => refundHolds(tx, stakeId, 'CANCELLED', 'Hủy lượt đặt Xu'))
  }

  /** Refunds every held side (used when a started match is aborted by the system). */
  async refundStake(stakeId: string) {
    return serialTransaction(this.db, async tx => refundHolds(tx, stakeId, 'REFUNDED', 'Hoàn Xu do trận bị hủy'))
  }

  /** Links the escrowed stake to the match that consumed it. */
  async attachMatch(stakeId: string, matchId: string) {
    await this.db.matchStake.updateMany({ where: { id: stakeId, matchId: null }, data: { matchId } })
  }
}

async function refundHolds(tx: Tx, stakeId: string, status: 'CANCELLED' | 'REFUNDED', reason: string) {
  const stake = await tx.matchStake.findUnique({ where: { id: stakeId } })
  if (!stake || !['PENDING', 'HELD'].includes(stake.status)) return { stakeId, status: stake?.status ?? 'NOT_FOUND' }
  if (status === 'CANCELLED' && stake.matchId)
    throw new PublicError(409, 'STAKE_IN_MATCH', 'Trận đã bắt đầu, không hủy được lượt đặt Xu.')
  for (const accountId of [stake.playerAId, stake.playerBId]) {
    const hold = await tx.xuTransaction.findFirst({ where: { matchStakeId: stake.id, accountId, kind: 'STAKE_HOLD' }, select: { id: true } })
    if (!hold) continue
    const refundKey = `stake:${stake.id}:refund:${accountId}`
    const existing = await tx.xuTransaction.findUnique({ where: { idempotencyKey: refundKey } })
    if (!existing) await creditXu(tx, accountId, stake.stake, 'STAKE_REFUND', `${reason}: +${stake.stake} Xu`, refundKey, stake.id)
  }
  await tx.matchStake.update({ where: { id: stake.id }, data: { status, settledAt: new Date() } })
  return { stakeId: stake.id, status }
}

/**
 * Settles a HELD stake inside the caller's transaction (match-result): winner receives
 * the pot minus rake, a draw (winnerAccountId null) refunds both sides. No-op if already settled.
 */
export async function settleStakeTx(tx: Tx, stakeId: string, winnerAccountId: string | null, matchId?: string) {
  const stake = await tx.matchStake.findUnique({ where: { id: stakeId } })
  if (!stake || !['PENDING', 'HELD'].includes(stake.status)) return null
  if (matchId && !stake.matchId) await tx.matchStake.update({ where: { id: stake.id }, data: { matchId } })
  if (stake.status === 'PENDING') {
    // A started match should always be HELD; refund whatever was held defensively.
    await refundHolds(tx, stake.id, 'REFUNDED', 'Hoàn Xu do trận chưa đủ lượt đặt')
    return stake
  }
  if (!winnerAccountId) {
    await refundHolds(tx, stake.id, 'REFUNDED', 'Hòa trận, hoàn Xu đặt')
    return stake
  }
  const pot = stake.stake * 2
  const rake = Math.floor(pot * stake.rakeBps / 10000)
  const payout = pot - rake
  const winKey = `stake:${stake.id}:win:${winnerAccountId}`
  const existing = await tx.xuTransaction.findUnique({ where: { idempotencyKey: winKey } })
  if (!existing) await creditXu(tx, winnerAccountId, payout, 'STAKE_WIN', `Thắng trận ${stake.game}: nhận ${payout} Xu`, winKey, stake.id)
  await tx.matchStake.update({
    where: { id: stake.id },
    data: { status: 'SETTLED', winnerId: winnerAccountId, payout, rakeAmount: rake, ...(matchId && !stake.matchId ? { matchId } : {}), settledAt: new Date() }
  })
  return stake
}
