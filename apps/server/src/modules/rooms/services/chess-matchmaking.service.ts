import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import type { QueueEntry } from '../../../realtime/events/gateway-context.js'
import type { StockfishService } from '../../../infrastructure/bots/stockfish.service.js'
import { botKey, ensureChessRating } from '../../games/services/chess-rating.service.js'
import { LobbyStore, type ActiveRoom } from './room.service.js'
import { armRankedReadyWindow, expirePendingRanked, matchmakingCancelEpoch, runMatchmakingCommand, tryStartPendingRanked } from './ranked-ready.js'
import { afterRoomCommit, type RoomRuntime } from '../../../realtime/room-runtime.js'

export function matchmakingWindow(waitMs: number) { return Math.min(500, 100 + Math.floor(waitMs / 10000) * 50) }
const botNames = ['Mầm Non', 'Tân Binh', 'Kỵ Sĩ', 'Tượng Ngà', 'Thành Lũy', 'Tinh Tú', 'Bão Lửa', 'Phượng Hoàng', 'Thiên Hà', 'Bắc Đẩu', 'Sao Băng']

export class ChessMatchmaking {
  private busy = false
  private stopped = false
  private seeding?: Promise<void>
  private readyBusy = false
  private pendingPairings = new Map<QueueEntry, { groups: Array<[string, QueueEntry]>; bot?: { id: string; name: string; elo: number; rating: number }; actionId: string }>()
  private readonly readyTimer: ReturnType<typeof setInterval>
  constructor(private readonly context: {
    io: Server; prisma: PrismaClient; store: LobbyStore; queued: Map<string, QueueEntry>
    stockfish: StockfishService; publish: (room: ActiveRoom) => void; capture: () => Promise<void>; runtime?: RoomRuntime
  }) {
    this.readyTimer = setInterval(() => { void this.checkReady().catch(() => undefined) }, 500)
    this.readyTimer.unref?.()
  }

  /** Starts pending ranked rooms once everyone accepted, or cancels them after the 15s window. */
  private async checkReady() {
    if (this.stopped || this.readyBusy) return
    this.readyBusy = true
    try {
      for (const candidate of this.context.store.allRooms()) {
        const deadline = candidate.readyDeadlineAt
        if (!deadline || candidate.game !== 'CHESS') continue
        const cancellationEpochs = new Map(candidate.players.flatMap(player => player.accountId ? [[player.accountId, matchmakingCancelEpoch(this.context.queued, player.accountId)] as const] : []))
        const expired = await runMatchmakingCommand(this.context.runtime, {
          codes: [candidate.code], actorId: 'matchmaking:chess:' + candidate.code,
          actorIds: candidate.players.flatMap(player => player.accountId ? [player.accountId] : []),
          event: 'matchmaking:ready', actionId: 'ready:' + candidate.code + ':' + deadline, payload: { deadline }
        }, async () => {
          const room = this.context.store.getRoom(candidate.code)
          if (this.stopped || !room || room.readyDeadlineAt !== deadline) return false
          if (await tryStartPendingRanked(this.context, room)) return false
          return expirePendingRanked(this.context, room, member => {
            if (!member.accountId || member.rating === undefined || matchmakingCancelEpoch(this.context.queued, member.accountId) !== cancellationEpochs.get(member.accountId)) return
            const socket = this.context.io.sockets.sockets.get(member.socketId)
            if (!socket?.connected || socket.data.session.accountId !== member.accountId || this.context.queued.has(member.accountId)) return
            this.context.queued.set(member.accountId, {
              members: [member.socketId], game: 'CHESS', mode: 'RANKED',
              pool: room.settings?.chessPool, since: Date.now(), rating: member.rating, placements: member.placementPlayed
            })
          })
        })
        if (expired) await this.tick()
      }
    } finally { this.readyBusy = false }
  }

  async join(accountId: string, socketId: string, pool: ChessPool) {
    const { queued, prisma } = this.context
    if (this.context.io.sockets.sockets.get(socketId)?.data.session.accountId !== accountId)
      throw new Error('Phiên tìm trận không hợp lệ.')
    if (queued.size >= 500 && !queued.has(accountId)) throw new Error('Hàng đợi đã đầy.')
    // Reserve before awaiting DB so cancel/rejoin cannot resurrect a stale request.
    const entry: QueueEntry = { members: [socketId], game: 'CHESS', mode: 'RANKED', pool, since: Date.now() }
    queued.set(accountId, entry)
    try {
      const rating = await ensureChessRating(prisma, accountId, pool)
      if (queued.get(accountId) !== entry || !this.valid(entry)) return { waiting: false, cancelled: true }
      entry.rating = rating.rating
      entry.placements = rating.placementPlayed
      await this.tick()
      const code = this.context.store.getSocketRoomCode(socketId)
      return code ? { waiting: false, code } : { waiting: queued.get(accountId) === entry, rating: rating.rating }
    } catch (error) {
      if (queued.get(accountId) === entry) queued.delete(accountId)
      throw error
    }
  }

  private valid(entry: QueueEntry) {
    return !this.stopped && entry.members.length === 1 && entry.members.every(id => {
      const socket = this.context.io.sockets.sockets.get(id)
      return socket?.connected && !socket.data.session.account.isGuest &&
        !this.context.store.getSocketRoomCode(id) &&
        !this.context.store.allRooms().some(room => room.players.some(player =>
          player.accountId === socket.data.session.accountId))
    })
  }

  private async seedBots() {
    if (!this.seeding) this.seeding = (async () => {
      for (let index = 0; index <= 10; index++) {
        const elo = 500 + index * 250, id = 'stockfish-' + elo
        await this.context.prisma.botProfile.upsert({ where: { id },
          create: { id, name: botNames[index], engineElo: elo }, update: {} })
        for (const pool of Object.keys(CHESS_POOLS)) await this.context.prisma.chessRating.upsert({
          where: { ownerKey_pool: { ownerKey: botKey(id), pool } },
          create: { ownerKey: botKey(id), botId: id, pool, rating: elo, peakRating: elo, placementPlayed: 10 }, update: {}
        })
      }
    })().catch(error => { this.seeding = undefined; throw error })
    return this.seeding
  }

  async tick(now = Date.now()) {
    if (this.busy || this.stopped) return
    this.busy = true
    try {
      // Reconcile an uncertain creation before selecting a different opponent or bot.
      for (const pending of [...this.pendingPairings.values()]) await this.create(pending.groups, pending.bot)
      const { queued, prisma } = this.context
      for (const [key, entry] of queued) if (entry.pool && !this.valid(entry)) queued.delete(key)
      const entries = [...queued.entries()].filter(([, entry]) => entry.pool && entry.rating !== undefined)
      // Pair eligible humans throughout the queue before considering any bot.
      for (const [key, entry] of entries) await this.pairHuman(key, entry, now)
      for (const [key, entry] of entries) {
        if (queued.get(key) !== entry || !this.valid(entry)) continue
        if (now - entry.since! >= 30000 && this.context.stockfish.available) {
          await this.seedBots()
          const bots = await prisma.chessRating.findMany({ where: { pool: entry.pool, bot: { enabled: true } }, include: { bot: true } })
          const busyBots = new Set(this.context.store.allRooms().filter(room => room.readyDeadlineAt ||
            (room.matchId && (!room.chessState?.winner || !room.ratingResults)))
            .flatMap(room => room.players.map(player => player.botProfileId).filter(Boolean)))
          bots.sort((a, b) => Math.abs(a.rating - entry.rating!) - Math.abs(b.rating - entry.rating!))
          const bot = bots.find(candidate => !busyBots.has(candidate.botId!))
          // A human may have arrived while the bot profiles were loading.
          if (await this.pairHuman(key, entry, now)) continue
          if (bot?.bot && Math.abs(bot.rating - entry.rating!) <= matchmakingWindow(now - entry.since!) &&
              queued.get(key) === entry && this.valid(entry))
            await this.create([[key, entry]], { id: bot.bot.id, name: bot.bot.name, elo: bot.bot.engineElo, rating: bot.rating })
        }
      }
    } finally { this.busy = false }
  }

  private async pairHuman(key: string, entry: QueueEntry, now: number) {
    const { queued, prisma } = this.context
    if (queued.get(key) !== entry || !this.valid(entry)) return false
    const candidates = [...queued.entries()].filter(([otherKey, other]) =>
      otherKey !== key && other.pool === entry.pool && other.rating !== undefined && this.valid(other) &&
      Math.abs(other.rating - entry.rating!) <= Math.max(
        matchmakingWindow(now - entry.since!), matchmakingWindow(now - other.since!)))
      .sort((a, b) => Math.abs(a[1].rating! - entry.rating!) - Math.abs(b[1].rating! - entry.rating!))
    for (const [otherKey, other] of candidates) {
      const blocked = await prisma.friendship.findFirst({ where: { status: 'BLOCKED',
        OR: [{ lowId: key, highId: otherKey }, { lowId: otherKey, highId: key }] } })
      if (blocked || queued.get(key) !== entry || queued.get(otherKey) !== other || !this.valid(entry) || !this.valid(other)) continue
      if (await this.create([[key, entry], [otherKey, other]])) return true
    }
    return false
  }

  private async create(groups: Array<[string, QueueEntry]>, bot?: { id: string; name: string; elo: number; rating: number }) {
    const firstEntry = groups[0][1]
    let pending = this.pendingPairings.get(firstEntry)
    if (!pending) { pending = { groups, bot, actionId: randomUUID() }; this.pendingPairings.set(firstEntry, pending) }
    // Retain the complete command until storage confirms its outcome, even if cancel or
    // a new queue request replaced a reservation while the previous receipt was lost.
    groups = pending.groups; bot = pending.bot
    const actionId = pending.actionId
    // Keep the reservation if the event transaction or its reconciliation lookup fails.
    const created = await runMatchmakingCommand(this.context.runtime, {
      codes: [], actorId: groups[0][0], actorIds: groups.map(([accountId]) => accountId),
      event: 'matchmaking:paired', actionId, payload: { accounts: groups.map(([accountId]) => accountId), bot: bot?.id ?? null }
    }, async () => {
      const { io, store, queued, publish } = this.context
      if (groups.some(([key, entry]) => queued.get(key) !== entry || !this.valid(entry))) return
      const first = groups[0][1], leader = io.sockets.sockets.get(first.members[0])!
      const pool = first.pool!, preset = CHESS_POOLS[pool]
      // Reservation and room membership are synchronous: cancel cannot split a pairing.
      const { room } = store.createRoom({ socketId: leader.id, nickname: leader.data.session.account.displayName,
        name: `${preset.label} ${preset.clock} · Xếp hạng`, game: 'CHESS', visibility: 'PRIVATE',
        settings: { mode: 'RANKED', chessPool: pool, timeSeconds: preset.seconds, increment: preset.increment, turnSeconds: preset.turnSeconds } })
      room.matchmakingManaged = true
      for (let i = 0; i < groups.length; i++) {
        const [accountId, entry] = groups[i], socket = io.sockets.sockets.get(entry.members[0])!
        if (i) {
          const joined = store.joinRoom({ socketId: socket.id, code: room.code, nickname: socket.data.session.account.displayName })
          if (!joined.ok) throw new Error(joined.error)
        }
        const member = store.member(socket.id)!
        // Humans must explicitly accept inside the 15s window; the bot (if any) is auto-ready.
        member.accountId = accountId; member.registered = true; member.connected = true; member.ready = false
        member.rating = entry.rating; member.placementPlayed = entry.placements
        afterRoomCommit(() => { if (queued.get(accountId) === entry) queued.delete(accountId) })
        void socket.join(room.code)
      }
      room.settings!.locked = true
      if (bot) store.addChessBot(room, bot.elo, bot)
      armRankedReadyWindow(room)
      store.systemMessage(room, 'Đã tìm thấy đối thủ! Bấm Sẵn sàng trong 15 giây để vào ván.')
      publish(room)
      return room.code
    })
    this.pendingPairings.delete(firstEntry)
    if (created && !this.context.runtime) await this.context.capture()
    return Boolean(created)
  }

  stop() { this.stopped = true; clearInterval(this.readyTimer) }
}
