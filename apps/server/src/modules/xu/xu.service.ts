import type { Account, Game, Prisma, PrismaClient } from '@prisma/client'
import type { DailyMissionClaim, DailyMissionsView } from '@multigame/contracts/cosmetics'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'
import { serialTransaction } from '../../shared/database/transaction.js'
import { pageQuery } from '../cosmetics/cosmetics.schemas.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'
import { getXuConfig } from './xu-config.service.js'
import { checkBotFunding } from './bot-finance.service.js'

export {
  XU_PER_VANG, XU_NEWBIE_GRANT, XU_DAILY_GRANT, XU_MIN_STAKE, XU_MAX_STAKE,
  XU_STAKE_PRESETS, XU_DEFAULT_STAKE, XU_RAKE_BPS
} from './xu.constants.js'
import { XU_DEFAULT_STAKE } from './xu.constants.js'
const XU_BALANCE_CAP = 2000000000
/** Marker passed as the winner when the virtual opponent (funded by the system wallet) wins. */
export const SYSTEM_BOT_WINNER = 'system-bot'
const SYSTEM_BOT_USERNAME = 'system-bot'

type Tx = Prisma.TransactionClient

type EscrowRoomLike = {
  code: string
  game: Game
  settings?: { xuStake?: number; botPractice?: boolean } | null
  players: Array<{ isBot?: boolean; accountId?: string }>
}

/**
 * Automatic escrow when a casual table fills: joining the table IS placing the stake.
 * Two humans escrow from their wallets; a human vs virtual opponent escrows from their
 * wallet while the system wallet funds the bot side. Rolls back the first hold if the
 * second side cannot be funded. Returns null when the table is not (yet) escrowable.
 */
export async function autoEscrowRoom(db: PrismaClient | Tx, room: EscrowRoomLike) {
  if (room.settings?.botPractice) return null
  const stake = room.settings?.xuStake ?? XU_DEFAULT_STAKE
  if (room.players.length !== 2) return null
  const humans = room.players.filter(player => !player.isBot)
  if (humans.length < 1 || humans.some(player => !player.accountId)) return null
  return serialTransaction(db, async tx => {
    const xu = new XuService(tx)
    const input = { roomCode: room.code, game: room.game, stake }
    if (humans.length === 1) return xu.acceptStakeVsBot({ ...input, humanId: humans[0].accountId! })
    const playerIds: [string, string] = [humans[0].accountId!, humans[1].accountId!]
    await xu.acceptStake({ ...input, playerIds, actorId: playerIds[0] })
    return xu.acceptStake({ ...input, playerIds, actorId: playerIds[1] })
  })
}

/** Creates the Xu wallet on first touch and grants the one-time newbie Xu (configurable, default 1000). */
export async function ensureXuWallet(tx: Tx, accountId: string, newbieGrant?: number) {
  const existing = await tx.xuWallet.findUnique({ where: { accountId } })
  if (existing) return existing
  newbieGrant ??= (await getXuConfig(tx)).newbieGrant
  const wallet = await tx.xuWallet.create({ data: { accountId, balance: newbieGrant } })
  if (newbieGrant > 0) await tx.xuTransaction.create({
    data: {
      accountId, amount: newbieGrant, balanceAfter: newbieGrant, kind: 'NEWBIE_GRANT',
      reason: 'Quà tân thủ vào game', idempotencyKey: `xu:newbie:${accountId}`
    }
  })
  return wallet
}

async function creditXu(tx: Tx, accountId: string, amount: number, kind: string, reason: string, idempotencyKey: string,
  { matchStakeId, newbieGrant }: { matchStakeId?: string; newbieGrant?: number } = {}) {
  await ensureXuWallet(tx, accountId, newbieGrant)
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

const vietnamDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
export function vietnamDateKey(date = new Date()): string {
  return vietnamDay.format(date)
}

const dailyMissions = [
  { id: 'finish-one', title: 'Khởi động', description: 'Hoàn thành 1 trận đấu.', target: 1, reward: 50 },
  { id: 'win-one', title: 'Giành chiến thắng', description: 'Thắng 1 trận đấu.', target: 1, reward: 100 },
  { id: 'play-two-games', title: 'Thử sức', description: 'Hoàn thành trận đấu ở 2 trò chơi khác nhau.', target: 2, reward: 100 }
] as const
export const dailyMissionParams = z.strictObject({ id: z.enum(dailyMissions.map(mission => mission.id)) })
const missionResult = z.object({ draw: z.boolean(), winners: z.array(z.string()) })
const missionPlayer = z.object({ accountId: z.string(), socketId: z.string().min(1) })

function missionKey(accountId: string, dateKey: string, id: string) {
  return `xu:mission:${accountId}:${dateKey}:${id}`
}

async function missionProgress(db: Tx, accountId: string, dateKey: string) {
  const start = new Date(`${dateKey}T00:00:00+07:00`)
  const matches = await db.matchRecord.findMany({
    where: {
      status: 'FINISHED', memberships: { some: { accountId } },
      endedAt: { gte: start, lt: new Date(start.getTime() + 86400000) }
    },
    select: { game: true, participants: true, result: true }
  })
  const won = matches.some(match => {
    const result = missionResult.safeParse(match.result)
    if (!result.success || result.data.draw || !Array.isArray(match.participants)) return false
    return match.participants.some(value => {
      const player = missionPlayer.safeParse(value)
      return player.success && player.data.accountId === accountId && result.data.winners.includes(player.data.socketId)
    })
  })
  return {
    'finish-one': matches.length,
    'win-one': Number(won),
    'play-two-games': new Set(matches.map(match => match.game)).size
  }
}

export class XuService {
  constructor(private readonly db: PrismaClient | Tx) {}

  async walletView(accountId: string) {
    const cfg = await getXuConfig(this.db)
    return serialTransaction(this.db, async tx => {
      const wallet = await ensureXuWallet(tx, accountId, cfg.newbieGrant)
      const active = await tx.matchStake.aggregate({
        where: {
          AND: [
            { OR: [{ playerAId: accountId }, { playerBId: accountId }] },
            { OR: [{ status: 'HELD' }, { status: 'PENDING', entries: { some: { accountId, kind: 'STAKE_HOLD' } } }] }
          ]
        },
        _sum: { stake: true }
      })
      const dailyClaim = await tx.xuTransaction.findFirst({
        where: { accountId, idempotencyKey: `xu:daily:${accountId}:${vietnamDateKey()}` },
        select: { id: true }
      })
      return {
        balance: wallet.balance, held: active._sum.stake ?? 0, xuPerVang: cfg.xuPerVang, newbieGrant: cfg.newbieGrant,
        dailyGrant: cfg.dailyGrant, dailyClaimedToday: Boolean(dailyClaim)
      }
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
    const cfg = await getXuConfig(this.db)
    if (!cfg.exchangeEnabled) throw new PublicError(409, 'XU_EXCHANGE_DISABLED', 'Đổi Vàng sang Xu tạm ngừng.')
    const xuAmount = input.amountVang * cfg.xuPerVang
    const key = `xu:exchange:${account.id}:${input.requestId}`
    return serialTransaction(this.db, async tx => {
      const previous = await tx.xuTransaction.findUnique({ where: { idempotencyKey: key }, select: { amount: true } })
      if (previous) {
        const debit = await tx.walletTransaction.findUnique({ where: { idempotencyKey: key }, select: { amount: true } })
        if (debit?.amount !== -input.amountVang)
          throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với số Vàng khác.')
        return {
          replayed: true, exchangedVang: -debit.amount, creditedXu: previous.amount,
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
      const xuWallet = await creditXu(tx, account.id, xuAmount, 'EXCHANGE_IN', `Đổi ${input.amountVang} Vàng sang ${xuAmount} Xu`, key, { newbieGrant: cfg.newbieGrant })
      return { replayed: false, exchangedVang: input.amountVang, creditedXu: xuAmount, balance: wallet.balance, xuBalance: xuWallet.balance }
    })
  }

  /** Daily Xu grant once per Vietnam calendar day, registered accounts only. */
  async claimDaily(account: Account) {
    if (account.isGuest) throw new PublicError(403, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ tài khoản đã đăng ký mới điểm danh nhận Xu.')
    const cfg = await getXuConfig(this.db)
    if (!cfg.dailyEnabled) throw new PublicError(409, 'XU_DAILY_DISABLED', 'Điểm danh nhận Xu tạm ngừng.')
    const key = `xu:daily:${account.id}:${vietnamDateKey()}`
    return serialTransaction(this.db, async tx => {
      await ensureXuWallet(tx, account.id, cfg.newbieGrant)
      const previous = await tx.xuTransaction.findFirst({ where: { idempotencyKey: key } })
      if (previous) {
        return { alreadyClaimed: true, credited: 0, xuBalance: (await tx.xuWallet.findUniqueOrThrow({ where: { accountId: account.id } })).balance }
      }
      const wallet = await creditXu(tx, account.id, cfg.dailyGrant, 'DAILY_GRANT', 'Điểm danh hằng ngày', key)
      return { alreadyClaimed: false, credited: cfg.dailyGrant, xuBalance: wallet.balance }
    })
  }

  private async missionConfig(account: Account) {
    if (account.isGuest) throw new PublicError(403, 'REGISTERED_ACCOUNT_REQUIRED', 'Nhiệm vụ hằng ngày cần tài khoản đã đăng ký.')
    const cfg = await getXuConfig(this.db)
    if (!cfg.dailyEnabled) throw new PublicError(409, 'XU_DAILY_DISABLED', 'Nhiệm vụ hằng ngày tạm ngừng.')
    return cfg
  }

  async missions(account: Account): Promise<DailyMissionsView> {
    await this.missionConfig(account)
    const dateKey = vietnamDateKey()
    const keys = dailyMissions.map(mission => missionKey(account.id, dateKey, mission.id))
    const [progress, claims] = await Promise.all([
      missionProgress(this.db, account.id, dateKey),
      this.db.xuTransaction.findMany({
        where: { accountId: account.id, idempotencyKey: { in: keys } }, select: { idempotencyKey: true }
      })
    ])
    const claimed = new Set(claims.map(entry => entry.idempotencyKey))
    return {
      dateKey,
      missions: dailyMissions.map(mission => ({
        ...mission, progress: Math.min(mission.target, progress[mission.id]),
        completed: progress[mission.id] >= mission.target, claimed: claimed.has(missionKey(account.id, dateKey, mission.id))
      }))
    }
  }

  async claimMission(account: Account, id: string): Promise<DailyMissionClaim> {
    const mission = dailyMissions.find(item => item.id === id)
    if (!mission) throw new PublicError(400, 'INVALID_MISSION', 'Nhiệm vụ không hợp lệ.')
    const cfg = await this.missionConfig(account)
    const dateKey = vietnamDateKey()
    const key = missionKey(account.id, dateKey, mission.id)
    return serialTransaction(this.db, async tx => {
      const previous = await tx.xuTransaction.findUnique({ where: { idempotencyKey: key }, select: { id: true } })
      if (previous) {
        const wallet = await tx.xuWallet.findUniqueOrThrow({ where: { accountId: account.id } })
        return { alreadyClaimed: true, credited: 0, xuBalance: wallet.balance }
      }
      const progress = await missionProgress(tx, account.id, dateKey)
      if (progress[mission.id] < mission.target)
        throw new PublicError(409, 'MISSION_INCOMPLETE', 'Bạn chưa hoàn thành nhiệm vụ này.')
      const wallet = await creditXu(tx, account.id, mission.reward, 'DAILY_GRANT', `Nhiệm vụ: ${mission.title}`, key, { newbieGrant: cfg.newbieGrant })
      return { alreadyClaimed: false, credited: mission.reward, xuBalance: wallet.balance }
    })
  }

  /** Entry gate for casual tables: the player must hold at least the table stake (available Xu). */
  async requireXuBalance(accountId: string, stake: number) {
    const cfg = await getXuConfig(this.db)
    return serialTransaction(this.db, async tx => {
      const wallet = await ensureXuWallet(tx, accountId, cfg.newbieGrant)
      if (wallet.balance < stake)
        throw new PublicError(409, 'INSUFFICIENT_XU_FOR_TABLE', `Bàn này cược ${stake} Xu, bạn còn ${wallet.balance} Xu. Hãy điểm danh nhận Xu hoặc đổi từ Vàng.`)
      return wallet.balance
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
    const cfg = await getXuConfig(this.db)
    if (!Number.isInteger(input.stake) || input.stake < cfg.minStake || input.stake > cfg.maxStake)
      throw new PublicError(400, 'INVALID_STAKE', `Mức đặt Xu phải từ ${cfg.minStake} đến ${cfg.maxStake} Xu.`)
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
            roomCode: input.roomCode, game: input.game, stake: input.stake, rakeBps: cfg.rakeBps,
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

  /**
   * Escrows a human stake against a virtual opponent: the human side is debited from
   * their wallet, the bot side is funded from the system wallet (house float).
   */
  async acceptStakeVsBot(input: { roomCode: string; game: Game; stake: number; humanId: string }) {
    const cfg = await getXuConfig(this.db)
    if (!Number.isInteger(input.stake) || input.stake < cfg.minStake || input.stake > cfg.maxStake)
      throw new PublicError(400, 'INVALID_STAKE', `Mức đặt Xu phải từ ${cfg.minStake} đến ${cfg.maxStake} Xu.`)
    return serialTransaction(this.db, async tx => {
      const botAccount = await tx.account.upsert({
        where: { username: SYSTEM_BOT_USERNAME },
        create: { username: SYSTEM_BOT_USERNAME, displayName: 'Đối thủ ảo', isGuest: true },
        update: {}
      })
      let stake = await tx.matchStake.findFirst({
        where: { roomCode: input.roomCode, status: { in: ['PENDING', 'HELD'] } },
        orderBy: { createdAt: 'desc' }
      })
      if (stake) {
        if (stake.stake !== input.stake || stake.playerAId !== input.humanId || stake.playerBId !== botAccount.id)
          throw new PublicError(409, 'STAKE_CHANGED', 'Mức Xu của trận đã thay đổi. Hãy hủy lượt đặt cũ rồi đặt lại.')
      } else {
        stake = await tx.matchStake.create({
          data: {
            roomCode: input.roomCode, game: input.game, stake: input.stake, rakeBps: cfg.rakeBps,
            playerAId: input.humanId, playerBId: botAccount.id
          }
        })
      }
      const holdKey = `stake:${stake.id}:hold:${input.humanId}`
      if (!await tx.xuTransaction.findUnique({ where: { idempotencyKey: holdKey } })) {
        const wallet = await debitXu(tx, input.humanId, stake.stake, 'STAKE_HOLD', `Đặt ${stake.stake} Xu cho trận ${input.game}`, holdKey, stake.id)
        if (!wallet) throw new PublicError(409, 'INSUFFICIENT_XU', `Bạn chưa đủ Xu để đặt ${stake.stake} Xu. Hãy điểm danh hoặc đổi từ Vàng.`)
      }
      const fundKey = `stake:${stake.id}:botfund`
      if (!await tx.systemXuLedger.findUnique({ where: { idempotencyKey: fundKey } })) {
        const fundedAt = new Date()
        await checkBotFunding(tx, stake.stake, fundedAt)
        await tx.systemWallet.upsert({ where: { id: 'platform' }, create: { id: 'platform', balance: 0 }, update: {} })
        const debited = await tx.systemWallet.updateMany({
          where: { id: 'platform', balance: { gt: -1000000000 } },
          data: { balance: { decrement: stake.stake } }
        })
        if (!debited.count) throw new PublicError(409, 'SYSTEM_XU_LIMIT', 'Quỹ hệ thống tạm thời không đặt được cược cho đối thủ ảo.')
        const system = await tx.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })
        await tx.systemXuLedger.create({
          data: {
            amount: -stake.stake, balanceAfter: system.balance, kind: 'BOT_STAKE_FUND',
            reason: `Quỹ hệ thống đặt ${stake.stake} Xu thay đối thủ ảo (bàn ${stake.roomCode})`,
            idempotencyKey: fundKey, accountId: input.humanId, matchStakeId: stake.id, createdAt: fundedAt
          }
        })
      }
      await tx.matchStake.update({ where: { id: stake.id }, data: { status: 'HELD' } })
      return { stakeId: stake.id, status: 'HELD', stake: stake.stake, acceptedAccountIds: [input.humanId] }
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

  private async sumXu(kind: string, sign: 'pos' | 'neg' | 'any' = 'any') {
    const row = await this.db.xuTransaction.aggregate({
      where: { kind, ...(sign === 'pos' ? { amount: { gt: 0 } } : sign === 'neg' ? { amount: { lt: 0 } } : {}) },
      _sum: { amount: true }
    })
    return row._sum.amount ?? 0
  }

  /** Platform Xu finance: balances, issuance vs sinks, rake income and a conservation check. */
  async financeSummary(days = 14) {
    const safeDays = Math.min(90, Math.max(1, Math.floor(days) || 14))
    const now = Date.now()
    const firstDay = vietnamDateKey(new Date(now - (safeDays - 1) * 86400000))
    const from = new Date(`${firstDay}T00:00:00+07:00`)
    const activeStake = { status: { in: ['PENDING', 'HELD'] } }
    const [availableAgg, systemWallet, holds, botHolds, newbie, daily, exchangeIn, adminPos, adminNeg, skinSpentNeg, rakeAgg, houseOutAgg, stakeCounts] = await Promise.all([
      this.db.xuWallet.aggregate({ _sum: { balance: true } }),
      this.db.systemWallet.findUnique({ where: { id: 'platform' } }),
      this.db.xuTransaction.aggregate({ where: { matchStake: activeStake, kind: 'STAKE_HOLD' }, _sum: { amount: true } }),
      this.db.systemXuLedger.aggregate({ where: { matchStake: activeStake, kind: 'BOT_STAKE_FUND' }, _sum: { amount: true } }),
      this.sumXu('NEWBIE_GRANT'),
      this.sumXu('DAILY_GRANT'),
      this.sumXu('EXCHANGE_IN'),
      this.sumXu('ADMIN_ADJUSTMENT', 'pos'),
      this.sumXu('ADMIN_ADJUSTMENT', 'neg'),
      this.sumXu('SKIN_PURCHASE_XU', 'neg'),
      this.db.systemXuLedger.aggregate({ where: { kind: 'RAKE_INCOME' }, _sum: { amount: true } }),
      this.db.systemXuLedger.aggregate({ where: { kind: 'HOUSE_GRANT_OUT' }, _sum: { amount: true } }),
      this.db.matchStake.groupBy({ by: ['status'], _count: { _all: true } })
    ])
    const held = -(holds._sum.amount ?? 0) - (botHolds._sum.amount ?? 0)
    const available = availableAgg._sum.balance ?? 0
    const systemBalance = systemWallet?.balance ?? 0
    const minted = newbie + daily + exchangeIn + adminPos
    const skinSpent = -skinSpentNeg
    const adminBurned = -adminNeg
    const rakeCollected = rakeAgg._sum.amount ?? 0
    const houseGranted = -(houseOutAgg._sum.amount ?? 0)
    const conservationGap = minted - (available + held + systemBalance + skinSpent + adminBurned)
    const counts = Object.fromEntries(stakeCounts.map(row => [row.status, row._count._all]))
    const [playerEntries, systemEntries] = await Promise.all([
      this.db.xuTransaction.findMany({
        where: { createdAt: { gte: from }, kind: { in: ['NEWBIE_GRANT', 'DAILY_GRANT', 'EXCHANGE_IN', 'SKIN_PURCHASE_XU'] } },
        select: { amount: true, kind: true, createdAt: true }
      }),
      this.db.systemXuLedger.findMany({
        where: { createdAt: { gte: from }, kind: 'RAKE_INCOME' },
        select: { amount: true, createdAt: true }
      })
    ])
    const buckets = new Map<string, { date: string; minted: number; rake: number; skinSpent: number }>()
    for (let offset = safeDays - 1; offset >= 0; offset--) {
      const date = vietnamDateKey(new Date(now - offset * 86400000))
      buckets.set(date, { date, minted: 0, rake: 0, skinSpent: 0 })
    }
    for (const entry of playerEntries) {
      const bucket = buckets.get(vietnamDateKey(entry.createdAt))
      if (!bucket) continue
      if (entry.kind === 'SKIN_PURCHASE_XU') bucket.skinSpent += -entry.amount
      else bucket.minted += entry.amount
    }
    for (const entry of systemEntries) {
      const bucket = buckets.get(vietnamDateKey(entry.createdAt))
      if (bucket) bucket.rake += entry.amount
    }
    return {
      available, held, systemBalance, rakeCollected, houseGranted,
      minted: { newbie, daily, exchangeIn, admin: adminPos, total: minted },
      skinSpent, adminBurned, conservationGap,
      stakes: {
        pending: counts.PENDING ?? 0, heldActive: counts.HELD ?? 0,
        settled: counts.SETTLED ?? 0, refunded: counts.REFUNDED ?? 0, cancelled: counts.CANCELLED ?? 0
      },
      series: [...buckets.values()]
    }
  }

  async stakesList(query: unknown) {
    const input = pageQuery.extend({
      status: z.enum(['PENDING', 'HELD', 'SETTLED', 'REFUNDED', 'CANCELLED']).optional(),
      game: z.enum(['CARO', 'CHESS', 'XIANGQI', 'UNO']).optional(),
      accountId: z.string().uuid().optional()
    }).parse(query)
    const where: Prisma.MatchStakeWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.game ? { game: input.game } : {}),
      ...(input.accountId ? { OR: [{ playerAId: input.accountId }, { playerBId: input.accountId }] } : {})
    }
    const [items, total] = await Promise.all([
      this.db.matchStake.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        include: {
          playerA: { select: { id: true, displayName: true, username: true } },
          playerB: { select: { id: true, displayName: true, username: true } }
        }
      }),
      this.db.matchStake.count({ where })
    ])
    return { items, total, page: input.page, pageSize: input.pageSize, pageCount: Math.ceil(total / input.pageSize) }
  }

  async stakeDetail(stakeId: string) {
    const stake = await this.db.matchStake.findUnique({
      where: { id: stakeId },
      include: {
        playerA: { select: { id: true, displayName: true, username: true } },
        playerB: { select: { id: true, displayName: true, username: true } },
        entries: { orderBy: { createdAt: 'asc' } },
        systemEntries: { orderBy: { createdAt: 'asc' } }
      }
    })
    if (!stake) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy lượt cược.')
    return stake
  }

  /** Admin emergency refund of a stuck PENDING/HELD escrow (step-up enforced at the route). */
  async refundStuckStake(actor: Account, stakeId: string, body: unknown) {
    requireAdmin(actor)
    const input = z.strictObject({ reason: z.string().trim().min(3).max(300), requestId: z.string().uuid() }).parse(body)
    return serialTransaction(this.db, async tx => {
      const stake = await tx.matchStake.findUnique({ where: { id: stakeId } })
      if (!stake) throw new PublicError(404, 'NOT_FOUND', 'Không tìm thấy lượt cược.')
      if (!['PENDING', 'HELD'].includes(stake.status)) return { stakeId, status: stake.status, replayed: true }
      await refundHolds(tx, stake.id, 'REFUNDED', `Admin hoàn cược: ${input.reason}`)
      await tx.auditLog.create({
        data: { actorId: actor.id, action: 'XU_STAKE_REFUND', targetId: stakeId, details: { reason: input.reason, requestId: input.requestId, roomCode: stake.roomCode, stake: stake.stake } }
      })
      return { stakeId, status: 'REFUNDED', replayed: false }
    })
  }

  async systemLedger(query: unknown) {
    const input = pageQuery.extend({ kind: z.enum(['RAKE_INCOME', 'HOUSE_GRANT_OUT']).optional() }).parse(query)
    const where: Prisma.SystemXuLedgerWhereInput = { ...(input.kind ? { kind: input.kind } : {}) }
    const [items, total] = await Promise.all([
      this.db.systemXuLedger.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      this.db.systemXuLedger.count({ where })
    ])
    return { items, total, page: input.page, pageSize: input.pageSize, pageCount: Math.ceil(total / input.pageSize) }
  }

  async exportSystemLedgerCsv(from?: string, to?: string) {
    const where: Prisma.SystemXuLedgerWhereInput = {
      ...((from || to) ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {})
    }
    const rows = await this.db.systemXuLedger.findMany({ where, orderBy: { createdAt: 'asc' }, take: 10000 })
    const esc = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const lines = ['id,createdAt,kind,amount,balanceAfter,accountId,matchStakeId,reason,idempotencyKey']
    for (const row of rows) lines.push([row.id, row.createdAt.toISOString(), row.kind, row.amount, row.balanceAfter, row.accountId ?? '', row.matchStakeId ?? '', row.reason, row.idempotencyKey].map(esc).join(','))
    return { filename: 'system-xu-ledger.csv', csv: lines.join('\n') }
  }

  /** Transfers Xu from the system (rake) wallet to a registered player. Step-up enforced at the route. */
  async houseGrant(actor: Account, body: unknown) {
    requireAdmin(actor)
    const input = z.strictObject({
      accountId: z.string().uuid(),
      amount: z.number().int().min(1).max(100000000),
      reason: z.string().trim().min(3).max(300),
      requestId: z.string().uuid()
    }).parse(body)
    const systemKey = `xu:house-grant:${actor.id}:${input.requestId}`
    return serialTransaction(this.db, async tx => {
      const previous = await tx.systemXuLedger.findUnique({ where: { idempotencyKey: systemKey } })
      if (previous) {
        if (previous.accountId !== input.accountId || previous.amount !== -input.amount)
          throw new PublicError(409, 'REQUEST_CONFLICT', 'Mã thao tác đã được sử dụng với nội dung khác.')
        return { replayed: true, xuBalance: (await tx.xuWallet.findUnique({ where: { accountId: input.accountId } }))?.balance ?? 0 }
      }
      const account = await tx.account.findUnique({ where: { id: input.accountId } })
      if (!account || account.isGuest) throw new PublicError(400, 'REGISTERED_ACCOUNT_REQUIRED', 'Chỉ tặng Xu từ quỹ cho tài khoản đã đăng ký.')
      await tx.systemWallet.upsert({ where: { id: 'platform' }, create: { id: 'platform', balance: 0 }, update: {} })
      const debited = await tx.systemWallet.updateMany({
        where: { id: 'platform', balance: { gte: input.amount } },
        data: { balance: { decrement: input.amount } }
      })
      if (!debited.count) throw new PublicError(409, 'SYSTEM_XU_INSUFFICIENT', 'Quỹ hệ thống không đủ Xu để tặng.')
      const system = await tx.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })
      await tx.systemXuLedger.create({
        data: { amount: -input.amount, balanceAfter: system.balance, kind: 'HOUSE_GRANT_OUT', reason: input.reason, idempotencyKey: systemKey, accountId: input.accountId }
      })
      const wallet = await creditXu(tx, input.accountId, input.amount, 'HOUSE_GRANT_IN', `Quỹ hệ thống tặng: ${input.reason}`, `xu:house-grant-in:${actor.id}:${input.requestId}`)
      await tx.auditLog.create({
        data: { actorId: actor.id, action: 'XU_HOUSE_GRANT', targetId: input.accountId, details: { amount: input.amount, reason: input.reason, systemBalanceAfter: system.balance, requestId: input.requestId } }
      })
      return { replayed: false, xuBalance: wallet.balance, systemBalance: system.balance }
    })
  }

  async userStats(accountId: string) {
    const [view, byKind, wageredAgg, wonAgg, wins, settledAsPlayer] = await Promise.all([
      this.walletView(accountId),
      this.db.xuTransaction.groupBy({ by: ['kind'], where: { accountId }, _sum: { amount: true } }),
      this.db.xuTransaction.aggregate({ where: { accountId, kind: 'STAKE_HOLD' }, _sum: { amount: true } }),
      this.db.xuTransaction.aggregate({ where: { accountId, kind: 'STAKE_WIN' }, _sum: { amount: true } }),
      this.db.matchStake.count({ where: { winnerId: accountId, status: 'SETTLED' } }),
      this.db.matchStake.count({ where: { status: 'SETTLED', winnerId: { not: null }, OR: [{ playerAId: accountId }, { playerBId: accountId }] } })
    ])
    return {
      ...view,
      byKind: Object.fromEntries(byKind.map(row => [row.kind, row._sum.amount ?? 0])),
      totalWagered: -(wageredAgg._sum.amount ?? 0),
      totalWon: wonAgg._sum.amount ?? 0,
      wins, losses: settledAsPlayer - wins
    }
  }

  /** Settled winner/loser pairs ranked by transferred stake — win-trading/farming signal for admins. */
  async farmPairs(limit = 20) {
    const rows = await this.db.matchStake.findMany({
      where: { status: 'SETTLED', winnerId: { not: null } },
      select: { playerAId: true, playerBId: true, winnerId: true, stake: true },
      orderBy: { createdAt: 'desc' }, take: 20000
    })
    const pairs = new Map<string, { loserId: string; winnerId: string; count: number; transferred: number }>()
    for (const row of rows) {
      const loserId = row.winnerId === row.playerAId ? row.playerBId : row.playerAId
      const key = `${loserId}>${row.winnerId}`
      const pair = pairs.get(key) ?? { loserId, winnerId: row.winnerId as string, count: 0, transferred: 0 }
      pair.count += 1
      pair.transferred += row.stake
      pairs.set(key, pair)
    }
    const top = [...pairs.values()].sort((a, b) => b.transferred - a.transferred).slice(0, Math.min(50, Math.max(1, limit)))
    const ids = [...new Set(top.flatMap(pair => [pair.loserId, pair.winnerId]))]
    const accounts = await this.db.account.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true, username: true } })
    const names = new Map(accounts.map(account => [account.id, account]))
    return top.map(pair => ({
      ...pair,
      loser: names.get(pair.loserId) ?? null,
      winner: names.get(pair.winnerId) ?? null
    }))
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
    if (!existing) await creditXu(tx, accountId, stake.stake, 'STAKE_REFUND', `${reason}: +${stake.stake} Xu`, refundKey, { matchStakeId: stake.id })
  }
  const botFund = await tx.systemXuLedger.findFirst({ where: { matchStakeId: stake.id, kind: 'BOT_STAKE_FUND' }, select: { id: true } })
  if (botFund) {
    const botRefundKey = `stake:${stake.id}:botrefund`
    if (!await tx.systemXuLedger.findUnique({ where: { idempotencyKey: botRefundKey } })) {
      await tx.systemWallet.upsert({ where: { id: 'platform' }, create: { id: 'platform', balance: 0 }, update: {} })
      const credited = await tx.systemWallet.updateMany({
        where: { id: 'platform', balance: { lte: XU_BALANCE_CAP - stake.stake } },
        data: { balance: { increment: stake.stake } }
      })
      if (!credited.count) throw new PublicError(409, 'INVALID_BALANCE', 'Quỹ hệ thống đã đạt giới hạn.')
      const system = await tx.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })
      await tx.systemXuLedger.create({
        data: { amount: stake.stake, balanceAfter: system.balance, kind: 'BOT_STAKE_REFUND', reason: `${reason}: quỹ thu hồi ${stake.stake} Xu đặt thay bot`, idempotencyKey: botRefundKey, accountId: stake.playerAId, matchStakeId: stake.id }
      })
    }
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
  if (winnerAccountId === SYSTEM_BOT_WINNER) {
    // Virtual opponent won: the whole payout (pot minus rake) returns to the system wallet
    // that funded the bot stake; the rake entry below credits the fee on top.
    const potKey = `stake:${stake.id}:botpot`
    if (!await tx.systemXuLedger.findUnique({ where: { idempotencyKey: potKey } })) {
      await tx.systemWallet.upsert({ where: { id: 'platform' }, create: { id: 'platform', balance: 0 }, update: {} })
      const credited = await tx.systemWallet.updateMany({
        where: { id: 'platform', balance: { lte: XU_BALANCE_CAP - payout } },
        data: { balance: { increment: payout } }
      })
      if (!credited.count) throw new PublicError(409, 'INVALID_BALANCE', 'Quỹ hệ thống đã đạt giới hạn.')
      const system = await tx.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })
      await tx.systemXuLedger.create({
        data: { amount: payout, balanceAfter: system.balance, kind: 'BOT_POT_INCOME', reason: `Đối thủ ảo thắng cược trận ${stake.game}: quỹ thu ${payout} Xu`, idempotencyKey: potKey, matchStakeId: stake.id }
      })
    }
  } else {
    const winKey = `stake:${stake.id}:win:${winnerAccountId}`
    const existing = await tx.xuTransaction.findUnique({ where: { idempotencyKey: winKey } })
    if (!existing) await creditXu(tx, winnerAccountId, payout, 'STAKE_WIN', `Thắng trận ${stake.game}: nhận ${payout} Xu`, winKey, { matchStakeId: stake.id })
  }
  if (rake > 0) {
    const rakeKey = `stake:${stake.id}:rake`
    const rakeExisting = await tx.systemXuLedger.findUnique({ where: { idempotencyKey: rakeKey } })
    if (!rakeExisting) {
      await tx.systemWallet.upsert({ where: { id: 'platform' }, create: { id: 'platform', balance: 0 }, update: {} })
      const credited = await tx.systemWallet.updateMany({
        where: { id: 'platform', balance: { lte: XU_BALANCE_CAP - rake } },
        data: { balance: { increment: rake } }
      })
      if (!credited.count) throw new PublicError(409, 'INVALID_BALANCE', 'Quỹ hệ thống đã đạt giới hạn.')
      const system = await tx.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })
      await tx.systemXuLedger.create({
        data: {
          amount: rake, balanceAfter: system.balance, kind: 'RAKE_INCOME',
          reason: `Phí hệ thống trận ${stake.game} (bàn ${stake.roomCode})`, idempotencyKey: rakeKey, matchStakeId: stake.id
        }
      })
    }
  }
  await tx.matchStake.update({
    where: { id: stake.id },
    data: { status: 'SETTLED', winnerId: winnerAccountId, payout, rakeAmount: rake, ...(matchId && !stake.matchId ? { matchId } : {}), settledAt: new Date() }
  })
  return stake
}
