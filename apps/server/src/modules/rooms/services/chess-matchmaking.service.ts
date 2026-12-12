import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import type { QueueEntry } from '../../../realtime/events/gateway-context.js'
import type { StockfishService } from '../../../infrastructure/bots/stockfish.service.js'
import { botKey, ensureChessRating } from '../../games/services/chess-rating.service.js'
import { persistMatch } from '../../games/services/match-result.service.js'
import { LobbyStore, type ActiveRoom } from './room.service.js'

export function matchmakingWindow(waitMs: number) { return Math.min(500, 100 + Math.floor(waitMs / 10000) * 50) }
const botNames = ['Mầm Non', 'Tân Binh', 'Kỵ Sĩ', 'Tượng Ngà', 'Thành Lũy', 'Tinh Tú', 'Bão Lửa', 'Phượng Hoàng', 'Thiên Hà', 'Bắc Đẩu', 'Sao Băng']

export class ChessMatchmaking {
  private busy = false
  private stopped = false
  private seeding?: Promise<void>
  constructor(private readonly context: {
    io: Server; prisma: PrismaClient; store: LobbyStore; queued: Map<string, QueueEntry>
    stockfish: StockfishService; publish: (room: ActiveRoom) => void; capture: () => Promise<void>
  }) {}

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
          const busyBots = new Set(this.context.store.allRooms().filter(room => room.matchId && (!room.chessState?.winner || !room.ratingResults))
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
      await this.create([[key, entry], [otherKey, other]])
      return true
    }
    return false
  }

  private async create(groups: Array<[string, QueueEntry]>, bot?: { id: string; name: string; elo: number; rating: number }) {
    const { io, store, queued, publish, prisma } = this.context
    if (groups.some(([key, entry]) => queued.get(key) !== entry || !this.valid(entry))) return
    const first = groups[0][1], leader = io.sockets.sockets.get(first.members[0])!
    const pool = first.pool!, preset = CHESS_POOLS[pool]
    // Reservation and room membership are synchronous: cancel cannot split a pairing.
    const { room } = store.createRoom({ socketId: leader.id, nickname: leader.data.session.account.displayName,
      name: `${preset.label} ${preset.clock} · Xếp hạng`, game: 'CHESS', visibility: 'PRIVATE',
      settings: { mode: 'RANKED', chessPool: pool, timeSeconds: preset.seconds, increment: preset.increment, turnSeconds: 0 } })
    room.matchmakingManaged = true
    for (let i = 0; i < groups.length; i++) {
      const [accountId, entry] = groups[i], socket = io.sockets.sockets.get(entry.members[0])!
      if (i) {
        const joined = store.joinRoom({ socketId: socket.id, code: room.code, nickname: socket.data.session.account.displayName })
        if (!joined.ok) throw new Error(joined.error)
      }
      const member = store.member(socket.id)!
      member.accountId = accountId; member.registered = true; member.connected = true; member.ready = true
      member.rating = entry.rating; member.placementPlayed = entry.placements
      queued.delete(accountId)
      void socket.join(room.code)
    }
    room.settings!.locked = true
    if (bot) store.addChessBot(room, bot.elo, bot)
    const started = store.startGame({ socketId: room.hostSocketId, code: room.code })
    if (!started.ok) throw new Error(started.error)
    await persistMatch(prisma, room)
    store.systemMessage(room, bot ? `Đã ghép với BOT ${bot.name} · ${bot.rating} Elo. Trận có tính xếp hạng.` : 'Đã tìm thấy đối thủ cùng thể thức. Ván xếp hạng bắt đầu!')
    publish(room)
    await this.context.capture()
  }
  stop() { this.stopped = true }
}
