import { randomInt, randomUUID } from 'node:crypto'
import type { Server } from 'socket.io'
import type { Prisma, PrismaClient } from '@prisma/client'
import type { VirtualClock, VirtualConfig, VirtualDashboard, VirtualGame, VirtualRoomInput } from '@multigame/contracts/admin'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { LobbyStore, MAX_ACTIVE_ROOMS, normalizeXuStake, randomPlayerName, type ActiveRoom } from './room.service.js'
import { fundRoom, writeWithRoom } from './room-escrow.service.js'
import { DEFAULT_AVATARS, defaultAvatarForSeed, defaultAvatarPath, randomDefaultAvatarPath } from '../../media/default-avatars.js'
import { afterRoomCommit, type RoomRuntime } from '../../../realtime/room-runtime.js'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { realtimeMetrics } from '../../../infrastructure/observability/realtime.metrics.js'
import {
  availableStakes, BOT_ELOS, CONFIG_KEY, configSchema, defaults, editable, effectiveConfig, roomTargets,
  validateStakes, VIRTUAL_GAMES, virtualConfigKeys, virtualRow, weighted, type ConfigRow
} from './virtual-config.js'

export type VirtualRoomsContext = {
  io: Server; store: LobbyStore; publish: (room: ActiveRoom) => void
  prisma?: PrismaClient; runtime?: RoomRuntime; lobbyChanged?: () => void
}
export type VirtualRoomGame = VirtualGame
type Reference = { code: string; id: string }
const services = new WeakMap<LobbyStore, VirtualRoomsService>()
export function virtualService(store?: LobbyStore) {
  const service = store && services.get(store)
  if (!service) throw new PublicError(503, 'ROOMS_OFFLINE', 'Dịch vụ phòng đang khởi động.')
  return service
}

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
export function virtualRoomsPerGameFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.VIRTUAL_ROOMS_PER_GAME ?? 0)
  return Number.isInteger(value) && value > 0 ? Math.min(value, 50) : 0
}
export function virtualBotRoomsPerGameFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.VIRTUAL_BOT_ROOMS_PER_GAME ?? 0)
  return Number.isInteger(value) && value > 0 ? Math.min(value, 20) : 0
}
export function pickVirtualClock(key: VirtualClock = weighted({ BULLET: 20, BLITZ: 30, RAPID: 35, STANDARD: 15 })) {
  const preset = CASUAL_CLOCKS[key]
  return { timeSeconds: preset.seconds, increment: preset.increment, turnSeconds: preset.turnSeconds }
}
export function virtualReadyDelayMs() { return randomInt(1000, 2501) }
export function virtualMoveDelayMs(elo: number) {
  if (elo < 1500) return randomInt(2500, 14001)
  if (elo < 2250) return randomInt(1500, 9001)
  return randomInt(700, 5001)
}

const reservedRooms = 20
const finished = (room: ActiveRoom) => Boolean(room.chessState?.winner || room.xiangqiState?.winner)
const occupied = (room: ActiveRoom) => room.players.some(player => !player.isBot)
const conflict = (message: string) => new PublicError(409, 'VIRTUAL_CONFLICT', message)
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue

export class VirtualRoomsService {
  private timer?: ReturnType<typeof setInterval>
  private stopped = false
  private pending = Promise.resolve()
  private ticking = false
  private readonly games: readonly VirtualGame[]
  private readonly initial: [number, number]
  private presets = availableStakes([])
  private config: VirtualConfig
  private enabled: readonly string[] = VIRTUAL_GAMES

  constructor(private readonly context: VirtualRoomsContext,
    options: { perGame?: number; botVsBotPerGame?: number; games?: readonly VirtualGame[]; startTimer?: boolean } = {}) {
    this.initial = [options.perGame ?? virtualRoomsPerGameFromEnv(), options.botVsBotPerGame ?? virtualBotRoomsPerGameFromEnv()]
    this.config = defaults(...this.initial, this.presets)
    this.games = options.games ?? VIRTUAL_GAMES
    services.set(context.store, this)
    if (options.startTimer !== false) this.start()
  }

  start() {
    if (this.timer || this.stopped) return
    const run = () => {
      if (this.ticking || this.stopped) return
      this.ticking = true
      void this.tick().catch(() => realtimeMetrics.count('scheduler_error')).finally(() => { this.ticking = false })
    }
    this.timer = setInterval(run, 500)
    this.timer.unref()
    run()
  }
  stop() {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    services.delete(this.context.store)
    return this.pending
  }

  // Serialize allocation across admin requests and the periodic reconciler. Per-room
  // mutations also use RoomRuntime so a concurrent player admission cannot race an edit.
  private enqueue<T>(task: () => Promise<T>) {
    const result = this.pending.then(task)
    this.pending = result.then(() => undefined, () => undefined)
    return result
  }
  private async mutate(codes: string[], event: string, work: () => Promise<void> | void) {
    const { runtime } = this.context
    if (!runtime) return work()
    const input = { codes, actorId: 'virtual:rooms', event, actionId: randomUUID() }
    for (let attempt = 0; ; attempt++) {
      try { await runtime.run(input, async () => { await work(); return null }); return }
      catch (error) {
        if (!(error instanceof PublicError) || error.code !== 'COMMIT_UNCERTAIN' || attempt >= 2) throw error
      }
    }
  }
  // Reuse the shared platform settings refresh. A late read cannot revert a local save.
  apply(rows: ConfigRow[]) {
    const saved = rows.find(row => row.key === CONFIG_KEY)
    const config = saved ? configSchema.parse(saved.value) : null
    if ((config?.revision ?? 0) < this.config.revision) return
    const enabled = rows.find(row => row.key === 'enabledGames')?.value
    this.enabled = Array.isArray(enabled) ? enabled.filter(g => typeof g === 'string') : VIRTUAL_GAMES
    this.presets = availableStakes(rows)
    this.config = effectiveConfig(config ?? defaults(...this.initial, this.presets), this.presets)
  }
  private online() {
    return new Set([...this.context.io.sockets.sockets.values()].map(socket => socket.data.session?.accountId).filter(Boolean)).size
  }
  private targets(online: number) {
    const target = (game: VirtualGame) => roomTargets(this.config.games[game], online, this.enabled.includes(game))
    return { CHESS: target('CHESS'), XIANGQI: target('XIANGQI') }
  }
  listVirtualRooms() {
    return this.context.store.allRooms().filter(room => room.virtualRoom)
      .sort((a, b) => Number(Boolean(b.virtualManual)) - Number(Boolean(a.virtualManual)) || b.createdAt.localeCompare(a.createdAt))
      .map(virtualRow)
  }
  dashboard(): VirtualDashboard & { perGame: number } {
    const all = this.context.store.allRooms(), online = this.online()
    const rooms = this.listVirtualRooms()
    return { rooms, online, targets: this.targets(online), config: this.config, presets: this.presets,
      perGame: this.config.games.CHESS.waiting, defaults: defaults(...this.initial, this.presets),
      capacity: MAX_ACTIVE_ROOMS, virtualCapacity: MAX_ACTIVE_ROOMS - reservedRooms, totalRooms: all.length,
      humanRooms: all.filter(room => !room.virtualRoom && occupied(room)).length,
      occupiedRooms: rooms.filter(room => room.humans > 0).length,
      emptyWaitingRooms: rooms.filter(room => room.status === 'WAITING' && !room.botVsBot && !room.retiring && room.humans === 0).length }
  }

  save(actorId: string, config: VirtualConfig) {
    return this.enqueue(async () => {
      const next = { ...config, revision: config.revision + 1 }
      const saved = await serialTransaction(this.context.prisma!, async tx => {
        const rows = await tx.platformConfig.findMany({ where: { key: { in: virtualConfigKeys } } })
        const before = rows.find(row => row.key === CONFIG_KEY)?.value
        if ((before ? configSchema.parse(before).revision : 0) !== config.revision)
          throw conflict('Cấu hình đã thay đổi. Hãy tải lại trang trước khi lưu.')
        const presets = availableStakes(rows)
        validateStakes(next, presets)
        await tx.platformConfig.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value: json(next) }, update: { value: json(next) } })
        await tx.auditLog.create({ data: { actorId, action: 'VIRTUAL_CONFIG_UPDATE', targetId: CONFIG_KEY, details: json({ before, after: next }) } })
        return presets
      })
      this.presets = saved
      this.config = effectiveConfig(next, saved)
    })
  }

  private async audit(actorId: string, action: string, targetId: string, details: unknown) {
    await writeWithRoom(this.context.prisma!, async tx => {
      await tx.auditLog.create({ data: { actorId, action, targetId, details: json(details) } })
    })
  }
  private resolve({code, id}: Reference) {
    const room = this.context.store.getRoom(code)
    if (!room?.virtualRoom || room.id !== id || room.matchmakingManaged || room.settings?.mode !== 'CASUAL')
      throw new PublicError(404, 'VIRTUAL_NOT_FOUND', 'Phòng ảo không còn tồn tại.')
    return room
  }
  private capacity(game: VirtualGame) {
    const all = this.context.store.allRooms()
    return Math.min(MAX_ACTIVE_ROOMS - reservedRooms - all.length,
      this.config.games[game].limit - all.filter(room => room.virtualRoom && room.game === game).length)
  }
  create(actorId: string, input: VirtualRoomInput, count: number) {
    return this.enqueue(() => this.mutate([], 'virtual:create', async () => {
      if (!this.enabled.includes(input.game)) throw conflict('Trò chơi đang tạm ngừng.')
      if (count > this.capacity(input.game)) throw conflict('Không còn đủ chỗ để tạo số phòng này.')
      if (count > 1 && input.profileId) throw conflict('Mỗi hồ sơ chỉ có thể chơi ở một phòng.')
      const created = Array.from({ length: count }, () => this.allocate(input, Date.now(), true))
      await this.audit(actorId, 'VIRTUAL_CREATE', created[0].code, { rooms: created.map(virtualRow) })
    }))
  }
  edit(actorId: string, ref: Reference, input: VirtualRoomInput) {
    return this.enqueue(() => this.mutate([ref.code], 'virtual:edit', async () => {
      const room = this.resolve(ref)
      if (!editable(room)) throw conflict('Chỉ được sửa phòng trống chưa bắt đầu hoặc giữ Xu.')
      if (room.game !== input.game || (input.botVsBot !== undefined && Boolean(room.virtualBotVsBot) !== input.botVsBot))
        throw conflict('Không thể đổi trò chơi hoặc loại phòng sau khi tạo.')
      const before = virtualRow(room)
      this.allocate({ ...input, botVsBot: before.botVsBot }, Date.now(), before.manual, room)
      await this.audit(actorId, 'VIRTUAL_EDIT', ref.code, { before, after: virtualRow(room) })
    }))
  }
  retire(actorId: string, refs: Reference[]) {
    return this.enqueue(() => this.mutate(refs.map(ref => ref.code), 'virtual:retire', async () => {
      const rooms = refs.map(ref => this.resolve(ref))
      await this.audit(actorId, 'VIRTUAL_RETIRE', refs[0].code, { rooms: rooms.map(virtualRow) })
      for (const room of rooms) {
        if (editable(room)) this.dissolve(room)
        else { room.virtualRetiring = true; this.context.publish(room) }
      }
    }))
  }

  private allocate(input: VirtualRoomInput, now: number, manual: boolean, existing?: ActiveRoom) {
    const { store, publish } = this.context
    const { game, botVsBot = false } = input, options = this.config.games[game]
    const others = store.allRooms().filter(room => room !== existing)
    const available = this.config.profiles.filter(profile => profile.game === game && profile.enabled &&
      !others.some(room => room.virtualProfileId === profile.id))
    const requestedElo = input.elo ?? Number(weighted(options.elos))
    const profile = input.profileId ? available.find(item => item.id === input.profileId)
      : !manual && !existing ? available.find(item => item.elo === requestedElo) : undefined
    if (input.profileId && !profile) throw conflict('Hồ sơ đang bận, bị khóa hoặc không thuộc trò chơi này.')
    const elo = profile?.elo ?? requestedElo
    const nickname = profile?.name ?? existing?.players[0].nickname ?? randomPlayerName(others.flatMap(room => room.players))
    const name = input.name ?? existing?.name ?? pickVirtualRoomName(new Set(others.filter(room => room.game === game).map(room => room.name)))
    const stake = botVsBot ? 0 : input.xuStake ?? Number(weighted(options.stakes))
    if (stake !== 0 && !this.presets.includes(stake)) throw new PublicError(400, 'INVALID_STAKE', 'Mức Xu không thuộc danh sách đang áp dụng.')
    const settings = {
      ...pickVirtualClock(input.clock ?? weighted(options.clocks)), allowSpectators: input.allowSpectators ?? options.allowSpectators,
      botPractice: !stake, xuStake: stake || undefined,
      xiangqiVariant: game === 'XIANGQI' ? input.variant ?? (randomInt(100) < options.openPercent ? 'OPEN' as const : 'HIDDEN' as const) : undefined
    }
    const room = existing ?? store.createRoom({ socketId: 'bot-virtual-' + randomUUID(), nickname, name, game, visibility: 'PUBLIC', settings }).room
    if (existing) {
      room.name = name
      Object.assign(room.settings!, settings)
      normalizeXuStake(room)
    }
    room.virtualRoom = true
    room.virtualBotVsBot = botVsBot
    room.virtualManual = manual
    room.virtualProfileId = profile?.id
    room.virtualExpiresAt = now + (input.minutes ?? randomInt(options.minMinutes, options.maxMinutes + 1)) * 60000
    const host = room.players[0]
    const avatarPath = profile ? defaultAvatarPath(profile.avatar ? DEFAULT_AVATARS[profile.avatar - 1] : defaultAvatarForSeed(profile.id))
      : host.avatarPath ?? randomDefaultAvatarPath()
    Object.assign(host, { nickname, isBot: true, botElo: elo, connected: true, ready: false, avatarPath })
    if (botVsBot && !existing) {
      const tier = BOT_ELOS.indexOf(elo)
      const guestElo = BOT_ELOS[Math.max(0, Math.min(BOT_ELOS.length - 1, tier + randomInt(-1, 2)))]
      if (game === 'CHESS') store.addChessBot(room, guestElo)
      else store.addXiangqiBot(room, guestElo)
      room.virtualBotReadyAt = now + randomInt(2000, 9001)
    }
    publish(room)
    return room
  }

  tick(now = Date.now()) {
    return this.enqueue(async () => {
      if (this.stopped) return
      const { store } = this.context
      const targets = this.targets(this.online())
      const due = store.allRooms().filter(room => room.virtualRoom && this.due(room, now))
      for (const room of due) {
        if (this.stopped) return
        await this.mutate([room.code], 'virtual:tick', async () => {
          const current = store.getRoom(room.code)
          if (current?.virtualRoom && current.id === room.id && this.due(current, now)) await this.advance(current, now)
        }).catch(() => realtimeMetrics.count('scheduler_error'))
      }
      for (const game of this.games) {
        const automatic = store.allRooms().filter(room => room.game === game && room.virtualRoom && !room.virtualManual && !room.virtualRetiring)
        const waiting = automatic.filter(room => !room.virtualBotVsBot && room.status === 'WAITING' && !occupied(room))
        const exhibitions = automatic.filter(room => room.virtualBotVsBot)
        const target = targets[game]
        const excess = [...waiting.slice(target.waiting), ...exhibitions.slice(target.exhibition)].slice(0, 10)
        let slots = Math.min(this.capacity(game), 10)
        if (this.stopped || (!excess.length && (slots <= 0 || (waiting.length >= target.waiting && exhibitions.length >= target.exhibition)))) continue
        await this.mutate(excess.map(room => room.code), 'virtual:balance', () => {
          for (const saved of excess) {
            const current = store.getRoom(saved.code)
            if (!current?.virtualRoom || current.id !== saved.id || occupied(current)) continue
            if (editable(current)) this.dissolve(current)
            else { current.virtualRetiring = true; this.context.lobbyChanged?.() }
          }
          slots = Math.min(10, this.capacity(game))
          for (let i = waiting.length; i < target.waiting && slots > 0; i++, slots--) this.allocate({ game }, now, false)
          for (let i = exhibitions.length; i < target.exhibition && slots > 0; i++, slots--) this.allocate({ game, botVsBot: true }, now, false)
        })
      }
    })
  }

  private due(room: ActiveRoom, now: number) {
    if (finished(room)) return Boolean((room.virtualBotVsBot || room.virtualRetiring) && (room.virtualFinishedAt ?? 0) <= now)
    if (room.status !== 'WAITING') return false
    if (room.virtualRetiring && !occupied(room)) return true
    if (!occupied(room) && room.settings?.xuStake && !this.presets.includes(room.settings.xuStake)) return true
    if ((room.virtualExpiresAt ?? Infinity) <= now) return true
    if (room.virtualBotVsBot) return (room.virtualBotReadyAt ?? 0) <= now
    const human = room.players.find(player => !player.isBot)
    return human?.ready && human.connected !== false ? (room.virtualBotReadyAt ?? 0) <= now : Boolean(room.virtualBotReadyAt)
  }

  private async advance(room: ActiveRoom, now: number) {
    if (finished(room)) {
      room.virtualFinishedAt ??= now + 20000
      if (room.virtualFinishedAt <= now) this.dissolve(room)
      return
    }
    if ((room.virtualExpiresAt ?? Infinity) <= now || (!occupied(room) &&
        (room.virtualRetiring || (room.settings?.xuStake && !this.presets.includes(room.settings.xuStake))))) {
      this.dissolve(room)
      return
    }
    const host = room.players.find(player => player.socketId === room.hostSocketId)
    if (!host?.isBot || room.players.length !== 2) return
    if (!room.virtualBotVsBot) {
      const human = room.players.find(player => !player.isBot)
      if (!human?.ready || human.connected === false) { delete room.virtualBotReadyAt; return }
      room.virtualBotReadyAt ??= now + virtualReadyDelayMs()
      if (now < room.virtualBotReadyAt) return
      if (this.context.prisma) await fundRoom(this.context.prisma, room)
    }
    for (const player of room.players) if (player.isBot) player.ready = true
    const started = this.context.store.startGame({ socketId: host.socketId, code: room.code })
    if (!started.ok) throw conflict(started.error)
    this.context.store.systemMessage(room, room.virtualBotVsBot ? 'Trận giao lưu giữa hai kỳ thủ máy bắt đầu!' : 'Đã đủ người. Ván giao lưu bắt đầu!')
    this.context.publish(room)
  }

  private dissolve(room: ActiveRoom) {
    const { io, store } = this.context
    const members = [...room.players, ...(room.spectators ?? [])]
    for (const member of members.filter(member => !member.isBot)) {
      afterRoomCommit(() => {
        io.to(member.socketId).emit('room:kicked', { reason: 'Phòng giao lưu đã kết thúc phiên. Mời bạn chọn phòng khác.' })
        void io.sockets.sockets.get(member.socketId)?.leave(room.code)
      })
    }
    for (const member of members) store.leaveRoom(member.socketId)
    this.context.lobbyChanged?.()
  }
}
