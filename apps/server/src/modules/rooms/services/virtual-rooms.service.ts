import { randomInt, randomUUID } from 'node:crypto'
import type { Server } from 'socket.io'
import { CHESS_CASUAL_DEFAULT } from '@multigame/contracts/chess'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { XIANGQI_CASUAL_DEFAULT, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { LobbyStore, randomPlayerName, type ActiveRoom } from './room.service.js'
import { XU_STAKE_PRESETS } from '../../xu/xu.constants.js'
import { fundRoom } from './room-escrow.service.js'
import type { RoomRuntime } from '../../../realtime/room-runtime.js'
import type { PrismaClient } from '@prisma/client'
import { randomDefaultAvatarPath } from '../../media/default-avatars.js'

/**
 * System-seeded casual rooms hosted by a bot persona (lobby seeding / testing only).
 * Disabled unless VIRTUAL_ROOMS_PER_GAME > 0. Never used for ranked, never touches the
 * wallet/economy, and every room carries a stable persona (name + Elo) for its whole
 * 60-120 minute lifetime. Admins can list them via GET /admin/virtual-rooms.
 */
export type VirtualRoomsContext = {
  io: Server
  store: LobbyStore
  publish: (room: ActiveRoom) => void
  prisma?: PrismaClient
  runtime?: RoomRuntime
}

const BOT_ELOS = [1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750]
/** Varied lobby titles so seeded rooms do not all read the same; picked without repetition per game. */
export const VIRTUAL_ROOM_NAME_TEMPLATES = [
  'Giao lưu thân thiện', 'Tranh tài cuối tuần', 'Tỷ thí một ván', 'Thư hùng đối đầu',
  'Đối ẩm trà chiều', 'Sàn đấu mở', 'Thử tài cao thấp', 'Gặp gỡ anh em',
  'Chung kết mini', 'Đấu trường nhỏ', 'Ván cờ giao hữu', 'Khiêu chiến một trận',
  'Sảnh chờ thân thiện', 'Tranh hùng hôm nay', 'Giao lưu nhẹ nhàng', 'Thử sức bạn bè'
]

export function pickVirtualRoomName(taken: ReadonlySet<string>): string {
  const available = VIRTUAL_ROOM_NAME_TEMPLATES.filter(name => !taken.has(name))
  const pool = available.length ? available : VIRTUAL_ROOM_NAME_TEMPLATES
  return pool[randomInt(pool.length)]
}
const VIRTUAL_GAMES = ['CHESS', 'XIANGQI'] as const
export type VirtualRoomGame = (typeof VIRTUAL_GAMES)[number]

export function virtualRoomsPerGameFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.VIRTUAL_ROOMS_PER_GAME ?? 0)
  return Number.isInteger(value) && value > 0 ? Math.min(value, 50) : 0
}

export function virtualBotRoomsPerGameFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.VIRTUAL_BOT_ROOMS_PER_GAME ?? 0)
  return Number.isInteger(value) && value > 0 ? Math.min(value, 20) : 0
}

/** Weighted casual clock preset so seeded rooms are not all the default 20+0. */
export function pickVirtualClock(): { timeSeconds: number; increment: number; turnSeconds: number } {
  const presets = Object.values(CASUAL_CLOCKS)
  const weights = [20, 30, 35, 15] // BULLET, BLITZ, RAPID, STANDARD by CASUAL_CLOCKS order
  let draw = randomInt(100)
  for (let index = 0; index < presets.length; index++) {
    draw -= weights[index] ?? 0
    if (draw < 0) {
      const preset = presets[index]
      return { timeSeconds: preset.seconds, increment: preset.increment, turnSeconds: preset.turnSeconds }
    }
  }
  const fallback = CASUAL_CLOCKS.RAPID
  return { timeSeconds: fallback.seconds, increment: fallback.increment, turnSeconds: fallback.turnSeconds }
}

/** Random hesitation before the bot host presses ready (ms), like a human entering the table. */
export function virtualReadyDelayMs(): number {
  return randomInt(1000, 2501)
}

/** Random pause before the next bot move in a virtual room (ms), scaled by persona Elo. */
export function virtualMoveDelayMs(elo: number): number {
  if (elo < 1500) return randomInt(2500, 14001)
  if (elo < 2250) return randomInt(1500, 9001)
  return randomInt(700, 5001)
}

export class VirtualRoomsService {
  private timer?: ReturnType<typeof setInterval>
  private stopped = false
  readonly perGame: number
  readonly botVsBotPerGame: number
  private readonly games: readonly VirtualRoomGame[]

  constructor(
    private readonly context: VirtualRoomsContext,
    options: { perGame?: number; botVsBotPerGame?: number; games?: readonly VirtualRoomGame[]; startTimer?: boolean } = {}
  ) {
    this.perGame = options.perGame ?? virtualRoomsPerGameFromEnv()
    this.botVsBotPerGame = options.botVsBotPerGame ?? virtualBotRoomsPerGameFromEnv()
    this.games = options.games ?? VIRTUAL_GAMES
    if (options.startTimer !== false && this.perGame > 0) {
      this.timer = setInterval(() => { void this.tick().catch(() => undefined) }, 500)
      this.timer.unref?.()
      void this.tick().catch(() => undefined)
    }
  }

  stop() {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
  }

  listVirtualRooms(): Array<{ code: string; game: string; status: string; nickname: string; elo: number | null; botVsBot: boolean; expiresAt: number | null; players: number }> {
    return this.context.store.allRooms()
      .filter(room => room.virtualRoom)
      .map(room => {
        const bot = room.players.find(player => player.isBot)
        return {
          code: room.code,
          game: room.game,
          status: room.status,
          nickname: bot?.nickname ?? '',
          elo: bot?.botElo ?? null,
          botVsBot: Boolean(room.virtualBotVsBot),
          expiresAt: room.virtualExpiresAt ?? null,
          players: room.players.length
        }
      })
  }

  async tick(now = Date.now()) {
    if (this.stopped || this.perGame <= 0) return
    const { store } = this.context
    for (const room of [...store.allRooms()]) {
      if (!room.virtualRoom) continue
      if (this.context.runtime && !room.virtualBotVsBot) {
        if (room.status !== 'WAITING' || (room.players.length < 2 && (room.virtualExpiresAt ?? Infinity) > now)) continue
        await this.context.runtime.run({ codes: [room.code], actorId: 'virtual:' + room.code, event: 'virtual:tick' }, async () => {
          const current = store.getRoom(room.code)
          if (!current?.virtualRoom || current.id !== room.id || current.status !== 'WAITING') return
          if (current.virtualExpiresAt && current.virtualExpiresAt <= now) this.dissolve(current)
          else await this.handleReady(current, now)
        })
        continue
      }
      await this.handleReady(room, now)
      this.handleBotVsBot(room, now)
      this.handleBotVsBotFinish(room, now)
      this.handleExpiry(room, now)
    }
    for (const game of this.games) {
      let waiting = store.allRooms().filter(room => room.virtualRoom && !room.virtualBotVsBot && room.game === game && room.status === 'WAITING').length
      while (waiting < this.perGame) {
        if (!this.createVirtualRoom(game, now, false)) break
        waiting++
      }
      let botVsBot = store.allRooms().filter(room => room.virtualRoom && room.virtualBotVsBot && room.game === game).length
      while (botVsBot < this.botVsBotPerGame) {
        if (!this.createVirtualRoom(game, now, true)) break
        botVsBot++
      }
    }
  }

  private createVirtualRoom(game: VirtualRoomGame, now: number, botVsBot: boolean): boolean {
    const { store, publish } = this.context
    const takenNames = store.allRooms().flatMap(room => room.players)
    const nickname = randomPlayerName(takenNames)
    const elo = BOT_ELOS[randomInt(BOT_ELOS.length)]
    const variant: XiangqiVariant = randomInt(2) === 0 ? 'OPEN' : 'HIDDEN'
    const clock = pickVirtualClock()
    const botSocketId = 'bot-virtual-' + randomUUID()
    const roomName = pickVirtualRoomName(new Set(store.allRooms().filter(r => r.virtualRoom && r.game === game).map(r => r.name)))
    let room: ActiveRoom
    try {
      room = store.createRoom({
        socketId: botSocketId,
        nickname,
        name: roomName,
        game,
        visibility: 'PUBLIC',
        settings: game === 'CHESS'
          ? { ...CHESS_CASUAL_DEFAULT, ...clock, xuStake: XU_STAKE_PRESETS[randomInt(XU_STAKE_PRESETS.length)] }
          : { ...XIANGQI_CASUAL_DEFAULT, ...clock, xiangqiVariant: variant, xuStake: XU_STAKE_PRESETS[randomInt(XU_STAKE_PRESETS.length)] }
      }).room
    } catch {
      return false
    }
    // Stable persona for the whole room lifetime: fixed name + Elo on the host bot member.
    room.virtualRoom = true
    room.virtualBotVsBot = botVsBot
    room.virtualExpiresAt = now + randomInt(60, 121) * 60000
    const host = room.players[0]
    Object.assign(host, { isBot: true, botElo: elo, connected: true, ready: false, avatarPath: randomDefaultAvatarPath() })
    if (botVsBot) {
      // Second persona at a neighbouring Elo tier; spectators can watch the pair play.
      const tier = BOT_ELOS.indexOf(elo)
      const guestElo = BOT_ELOS[Math.max(0, Math.min(BOT_ELOS.length - 1, tier + randomInt(-1, 2)))]
      try {
        if (game === 'CHESS') store.addChessBot(room, guestElo)
        else store.addXiangqiBot(room, guestElo)
      } catch {
        this.dissolve(room)
        return false
      }
    }
    publish(room)
    return true
  }

  private handleBotVsBot(room: ActiveRoom, now: number) {
    if (room.status !== 'WAITING') return
    const host = room.players.find(player => player.socketId === room.hostSocketId)
    if (!host?.isBot || room.players.length !== 2) return
    room.virtualBotReadyAt ??= now + randomInt(2000, 9001)
    if (now < room.virtualBotReadyAt) return
    host.ready = true
    for (const player of room.players) if (player.isBot) player.ready = true
    const started = this.context.store.startGame({ socketId: host.socketId, code: room.code })
    if (started.ok) {
      this.context.store.systemMessage(room, 'Trận giao lưu giữa hai kỳ thủ máy bắt đầu!')
      this.context.publish(room)
    }
  }

  /** Bot-vs-bot games close shortly after a winner is decided so a fresh pairing replaces them. */
  private handleBotVsBotFinish(room: ActiveRoom, now: number) {
    if (!room.virtualBotVsBot) return
    const winner = room.chessState?.winner ?? room.xiangqiState?.winner
    if (!winner) return
    room.virtualFinishedAt ??= now + 20000
    if (now >= room.virtualFinishedAt) this.dissolve(room)
  }

  private async handleReady(room: ActiveRoom, now: number) {
    if (room.status !== 'WAITING' || room.players.length !== 2) return
    const bot = room.players.find(player => player.isBot)
    const human = room.players.find(player => !player.isBot)
    if (!bot || !human || room.hostSocketId !== bot.socketId) return
    if (!human.ready || human.connected === false) {
      room.virtualBotReadyAt = undefined
      return
    }
    room.virtualBotReadyAt ??= now + virtualReadyDelayMs()
    if (now < room.virtualBotReadyAt) return
    bot.ready = true
    if (this.context.prisma) await fundRoom(this.context.prisma, room)
    const started = this.context.store.startGame({ socketId: bot.socketId, code: room.code })
    if (started.ok) {
      this.context.store.systemMessage(room, 'Đã đủ người. Ván giao lưu bắt đầu!')
      this.context.publish(room)
    }
  }

  private handleExpiry(room: ActiveRoom, now: number) {
    if (room.status !== 'WAITING' || !room.virtualExpiresAt || now < room.virtualExpiresAt) return
    this.dissolve(room)
  }

  dissolve(room: ActiveRoom) {
    const members = [...room.players, ...(room.spectators ?? [])]
    for (const member of members) {
      if (!member.isBot) {
        this.context.io.to(member.socketId).emit('room:kicked', { reason: 'Phòng giao lưu đã kết thúc phiên. Mời bạn chọn phòng khác.' })
      }
    }
    // Humans first: once only the bot remains, leaveRoom deletes the room outright.
    for (const member of [...members.filter(m => !m.isBot), ...members.filter(m => m.isBot)]) {
      this.context.store.leaveRoom(member.socketId)
      void this.context.io.sockets.sockets.get(member.socketId)?.leave(room.code)
    }
  }
}
