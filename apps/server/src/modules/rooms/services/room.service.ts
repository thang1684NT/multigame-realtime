import type { ChatMessage, GameKey, MatchScore, PlayerInfo, RoomSettings } from '@multigame/contracts'
import { CHESS_POOLS, CHESS_CASUAL_DEFAULT } from '@multigame/contracts/chess'
import { XIANGQI_RANKED, XIANGQI_CASUAL_DEFAULT, type XiangqiState } from '@multigame/contracts/xiangqi'
import { startXiangqi, moveXiangqi, tickXiangqi, xiangqiView, xiangqiBotPosition, type XiangqiVault } from '../../../game-engines/xiangqi/xiangqi.engine.js'
import { XU_DEFAULT_STAKE, XU_MAX_STAKE, XU_MIN_STAKE, XU_STAKE_GAMES } from '../../xu/xu.constants.js'
import { updateMatchScore } from '../../games/services/match-score.service.js'
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { caroEngine, type CaroGameState } from '../../../game-engines/caro/caro.engine.js'
import {
  moveChess,
  startChess,
  tickChess,
  type ChessState
} from '../../../game-engines/chess/chess.engine.js'
import {
  normalizeVietnamese,
  PICTIONARY_MIN_PLAYERS,
  pictionaryEngine,
  type DrawStroke,
  type PictionaryAction,
  type PictionaryLevel,
  PICTIONARY_IDLE_SECONDS,
  PICTIONARY_OFFLINE_SECONDS,
  wordsForLevel,
  type PictionaryGameState,
  type PictionaryPublicState,
  type ScoreEntry
} from '../../../game-engines/pictionary/pictionary.engine.js'
import { finishUnoGame, startUno, tickUno, unoOnAction, unoPublicState, unoCurrentSocketId, type UnoGameState } from '../../../game-engines/uno/uno.engine.js'
import type { UnoAction, UnoPublicState } from '@multigame/contracts/uno'
import { leaveMeo, meoView, startMeo, tickMeo, type MeoGame } from '../../../game-engines/meono/meono.engine.js'
import { UNO_TURN_SECONDS } from '@multigame/contracts/uno'
import { filterChatText } from '../../chat/services/chat-filter.service.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import { getWordPack } from '../../games/repositories/word.repository.js'
import { isCloseGuess } from '../../../game-engines/pictionary/close-guess.js'
import { defaultAvatarForSeed, defaultAvatarPath, randomDefaultAvatarPath } from '../../media/default-avatars.js'
export type { ChatMessage, PlayerInfo, RoomSettings } from '@multigame/contracts'

export type GameType = GameKey
export type RoomVisibility = 'PUBLIC' | 'PRIVATE'
export type RoomStatus = 'WAITING' | 'PLAYING'

export type ActiveRoom = {
  matchmakingManaged?: boolean
  /** Generic matchmaking-paired casual room (players preset ready by pairing; host starts manually). */
  pairedRoom?: boolean
  /** Bot-hosted casual rooms have their own lifecycle, independent of ranked matchmaking. */
  virtualRoom?: boolean
  virtualManual?: boolean
  virtualRetiring?: boolean
  virtualProfileId?: string
  virtualBotVsBot?: boolean
  virtualExpiresAt?: number
  virtualBotReadyAt?: number
  virtualFinishedAt?: number
  /** Ranked accept window deadline (epoch ms); cleared once the match starts or expires. */
  readyDeadlineAt?: number
  /** Accounts an admin removed from this room; they cannot rejoin it (server-only, never serialized). */
  kickedAccountIds?: string[]
  ratingResults?: Array<{ socketId: string; before: number; after: number; placementPlayed: number }>
  matchScore?: MatchScore
  id?: string
  version?: number
  lastActiveAt?: number
  finishReason?: string
  matchId?: string
  /** Active MatchStake escrow id for the pending/current casual match (server-side bookkeeping). */
  xuStakeId?: string
  /** Both players have escrowed the current settings.xuStake; consumed when a match starts. */
  xuLocked?: boolean
  settings?: RoomSettings
  passwordHash?: string
  spectators?: PlayerInfo[]
  chessState?: ChessState | null
  unoState?: UnoGameState | null
  meoState?: MeoGame
  /** Original participants needed for settlement after they leave a multiplayer round. */
  unoDepartedPlayers?: PlayerInfo[]
  xiangqiState?: XiangqiState | null
  actions?: Array<{ actor: string; type: string; payload: unknown; at: number }>
  code: string
  name: string
  game: GameType
  visibility: RoomVisibility
  status: RoomStatus
  maxPlayers: number
  hostSocketId: string
  players: PlayerInfo[]
  messages: ChatMessage[]
  caroState: CaroGameState | null
  pictionaryState: PictionaryGameState | null
  createdAt: string
}

export type PublicActiveRoom = Omit<ActiveRoom, 'pictionaryState' | 'unoState' | 'unoDepartedPlayers' | 'meoState'> & {
  meoState?: ReturnType<typeof meoView>
  hasPassword: boolean
  pictionaryState: PictionaryPublicState | null
  unoState: UnoPublicState | null
}

export type PublicRoomSummary = {
  virtualRoom: boolean
  botPractice: boolean
  status: RoomStatus
  allowSpectators: boolean
  spectatorCount: number
  hasPassword: boolean
  locked: boolean
  mode: 'CASUAL' | 'RANKED'
  timeSeconds?: number
  increment?: number
  turnSeconds?: number
  chessPool?: RoomSettings['chessPool']
  xiangqiVariant?: RoomSettings['xiangqiVariant']
  xuStake?: number
  roundSeconds?: number
  pictionaryLaps?: number
  pictionaryLevel?: PictionaryLevel
  code: string
  name: string
  game: GameType
  playerCount: number
  maxPlayers: number
  hostNickname: string
  hostElo?: number
  hostAvatarPath?: string
  opponentNickname?: string
  opponentAvatarPath?: string
  /** First players (join order, max 6) for lobby cards that show a full
   *  seat row instead of the two-player VS layout (UNO tables). */
  playerPreviews?: Array<{ nickname: string; avatarPath?: string; isHost?: boolean }>
  botVsBot?: boolean
  createdAt: string
}

export type RoomLeaveOutcome = {
  code: string
  updatedRoom?: ActiveRoom
}

export const ROOM_CODE_LENGTH = 6
export const MAX_CHAT_HISTORY = 100
export const MAX_ACTIVE_ROOMS = 200
export const MAX_EXPIRED_CODES = 1000
export function randomPlayerName(players: PlayerInfo[]) {
  const first = ['Minh', 'Hoàng', 'Khánh', 'Hải', 'Anh', 'Ngọc', 'Thanh', 'Quang', 'Gia', 'Bảo', 'Tuấn', 'Mai', 'Đức', 'Thảo', 'Phương', 'Dũng', 'Hằng', 'Quân', 'Tú', 'Sang']
  const last = ['Anh', 'Nam', 'Linh', 'An', 'Huy', 'Khang', 'Vy', 'Phúc', 'Long', 'Hà', 'Trâm', 'Sơn', 'Tuấn', 'Minh', 'Quân', 'Thảo', 'Dương', 'Khánh', 'Bảo', 'Ngọc']
  let name: string
  do { name = `${first[randomInt(first.length)]} ${last[randomInt(last.length)]}${randomInt(10, 100)}` }
  while (players.some(player => player.nickname === name))
  return name
}
export const MAX_PLAYERS_BY_GAME: Record<GameType, number> = {
  CARO: 2,
  PICTIONARY: 8,
  CHESS: 2,
  XIANGQI: 2,
  UNO: 6,
  MEONO: 5
}
const xiangqiVaults = new WeakMap<ActiveRoom, XiangqiVault>()

/** Only eligible two-seat casual matches can consume a stake. */
export function xuStakeApplicable(game: string, mode?: string, botPractice?: boolean): boolean {
  return (XU_STAKE_GAMES as readonly string[]).includes(game) && mode !== 'RANKED' && botPractice !== true
}

/**
 * A stake must be escrowed before start when a casual 2-player game has at least one
 * real-account human. Bot opponents (except explicit practice rooms) stake from the
 * system wallet, so they escrow too. Rooms driven without account sessions (legacy
 * unit harness) stay exempt so offline engines remain testable.
 */
export function xuStakeRequired(room: Pick<ActiveRoom, 'game' | 'settings' | 'players'>): boolean {
  const humans = room.players.filter(player => !player.isBot)
  return xuStakeApplicable(room.game, room.settings?.mode, room.settings?.botPractice)
    && (room.settings?.xuStake ?? 0) > 0
    && room.players.length === 2
    && humans.length >= 1
    && humans.every(player => Boolean(player.accountId))
}

/** A finished board can stay visible while the players fund the next game. */
export function waitingStakeId(room: ActiveRoom) {
  if (!room.matchId || room.xuLocked || room.settings?.xuAcceptedBy?.length) return room.xuStakeId
  return undefined
}

export function clearRoomStake(room: ActiveRoom) {
  delete room.xuStakeId
  room.xuLocked = false
  if (room.settings) room.settings.xuAcceptedBy = []
}

/** Applies the default stake (or removes it) and validates the configured amount. */
export function normalizeXuStake(room: ActiveRoom): void {
  if (!room.settings) return
  if (!xuStakeApplicable(room.game, room.settings.mode, room.settings.botPractice)) {
    delete room.settings.xuStake
    delete room.settings.xuAcceptedBy
    return
  }
  room.settings.xuStake ??= XU_DEFAULT_STAKE
  const stake = room.settings.xuStake
  if (!Number.isInteger(stake) || stake < XU_MIN_STAKE || stake > XU_MAX_STAKE)
    throw new Error(`Mức đặt Xu phải từ ${XU_MIN_STAKE} đến ${XU_MAX_STAKE} Xu.`)
}

function setBoardClockDefault(room: ActiveRoom, settings: Partial<RoomSettings> = {}) {
  if (!['CHESS', 'XIANGQI'].includes(room.game) || !room.settings || settings.turnSeconds !== undefined) return
  if (settings.timeSeconds !== undefined || settings.increment !== undefined)
    room.settings.turnSeconds = room.settings.timeSeconds === CHESS_CASUAL_DEFAULT.timeSeconds && room.settings.increment === CHESS_CASUAL_DEFAULT.increment ? CHESS_CASUAL_DEFAULT.turnSeconds : 0
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Disconnected UNO seats (departed seats are tracked inside the engine state). */
export function unoInactiveSeats(room: ActiveRoom): Set<string> {
  return new Set(room.players.filter((player) => player.connected === false).map((player) => player.socketId))
}

export function unoMatchPlayers(room: ActiveRoom): PlayerInfo[] {
  if (!room.unoState || !room.unoDepartedPlayers?.length) return room.players
  const seats = [...room.players, ...room.unoDepartedPlayers]
  return room.unoState.order.flatMap(id => seats.filter(player => player.socketId === id))
}

// A temporary disconnect alone must never decide the winner during the reconnect grace period.
function unoSkippedSeats(room: ActiveRoom) {
  const offline = unoInactiveSeats(room)
  return room.players.length - offline.size >= 2 ? offline : undefined
}

function unoGroupTable(room: ActiveRoom) {
  return room.game === 'UNO' && (room.unoState?.status === 'PLAYING' ? room.unoState.order.length : room.players.length) > 2
}

function configureUnoTable(room: ActiveRoom) {
  if (room.game !== 'UNO' || !room.settings) return
  if (!room.settings.turnSeconds || room.settings.mode === 'RANKED') room.settings.turnSeconds = UNO_TURN_SECONDS
  if (room.settings.mode === 'RANKED') room.maxPlayers = 4
}

export function serializeRoomForSocket(room: ActiveRoom, viewerSocketId = ''): PublicActiveRoom {
  return {
    finishReason: room.finishReason,
    hasPassword: Boolean(room.passwordHash),
    version: room.version,
    id: room.id,
    matchId: room.matchId,
    matchScore: room.matchScore,
    matchmakingManaged: room.matchmakingManaged,
    readyDeadlineAt: room.readyDeadlineAt,
    ratingResults: room.ratingResults,
    settings: unoGroupTable(room) ? { ...room.settings!, xuStake: undefined } : room.settings,
    spectators: room.spectators?.map((player) => ({ ...player })),
    chessState: room.chessState,
    xiangqiState: room.xiangqiState ? xiangqiView(room.xiangqiState, xiangqiVaults.get(room), viewerSocketId) : null,
    code: room.code,
    name: room.name,
    game: room.game,
    visibility: room.visibility,
    status: room.status,
    maxPlayers: room.maxPlayers,
    hostSocketId: room.hostSocketId,
    players: room.players.map((player) => ({ ...player })),
    ...(room.meoState && { meoState: meoView(room.meoState, room.players.some(p => p.socketId === viewerSocketId) ? viewerSocketId : '') }),
    messages: room.messages.map((message) => ({ ...message })),
    caroState: room.caroState ? caroEngine.getPublicState(room.caroState) : null,
    pictionaryState: room.pictionaryState
      ? pictionaryEngine.getPublicState(room.pictionaryState, viewerSocketId)
      : null,
    unoState: room.unoState
      ? unoPublicState(room.unoState, room.players.some(player => player.socketId === viewerSocketId) ? viewerSocketId : '', unoInactiveSeats(room))
      : null,
    createdAt: room.createdAt
  }
}

export class LobbyStore {
  private readonly baseRooms = new Map<string, ActiveRoom>()
  private readonly baseSocketToRoom = new Map<string, string>()
  private readonly drafts = new AsyncLocalStorage<{ rooms: Map<string, ActiveRoom>; sockets: Map<string, string>; expired: Set<string> }>()
  private get rooms() { return this.drafts.getStore()?.rooms ?? this.baseRooms }
  private get socketToRoom() { return this.drafts.getStore()?.sockets ?? this.baseSocketToRoom }
  private readonly baseExpiredCodes = new Set<string>()
  private get expiredCodes() { return this.drafts.getStore()?.expired ?? this.baseExpiredCodes }

  /** Bots restored from checkpoints saved before default avatars existed get one assigned on sight. */
  private ensureBotAvatars(room: { players: PlayerInfo[] }) {
    const taken = new Set(room.players.map(player => player.avatarPath).filter(Boolean) as string[])
    for (const player of room.players) {
      if (!player.isBot || player.avatarPath) continue
      const seeded = player.botProfileId ? defaultAvatarPath(defaultAvatarForSeed(player.botProfileId)) : undefined
      player.avatarPath = seeded && !taken.has(seeded) ? seeded : randomDefaultAvatarPath(taken)
      taken.add(player.avatarPath)
    }
  }

  listPublicRooms(): PublicRoomSummary[] {
    const summaries: PublicRoomSummary[] = []
    for (const room of this.rooms.values()) {
      if (room.visibility !== 'PUBLIC' || room.virtualRetiring) continue
      if (room.status === 'PLAYING' && !room.settings?.allowSpectators) continue
      this.ensureBotAvatars(room)
      const host = room.players.find((player) => player.socketId === room.hostSocketId)
      summaries.push({
        status: room.status,
        allowSpectators: Boolean(room.settings?.allowSpectators),
        spectatorCount: room.spectators?.length ?? 0,
        hasPassword: Boolean(room.passwordHash),
        locked: Boolean(room.settings?.locked),
        mode: room.settings?.mode ?? 'CASUAL',
        timeSeconds: room.settings?.timeSeconds,
        increment: room.settings?.increment,
        turnSeconds: room.settings?.turnSeconds,
        chessPool: room.settings?.chessPool,
        xiangqiVariant: room.settings?.xiangqiVariant,
        virtualRoom: Boolean(room.virtualRoom),
        botPractice: Boolean(room.settings?.botPractice),
        xuStake: unoGroupTable(room) ? undefined : room.settings?.xuStake,
        roundSeconds: room.settings?.roundSeconds,
        code: room.code,
        name: room.name,
        game: room.game,
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers,
        hostNickname: host?.nickname ?? 'Chủ phòng',
        hostElo: host?.botElo ?? host?.rating,
        hostAvatarPath: host?.avatarPath,
        opponentNickname: room.players.find(player => player.socketId !== host?.socketId)?.nickname,
        opponentAvatarPath: room.players.find(player => player.socketId !== host?.socketId)?.avatarPath,
        playerPreviews: room.players.slice(0, 6).map(player => ({
          nickname: player.nickname,
          ...(player.avatarPath ? { avatarPath: player.avatarPath } : {}),
          ...(player.socketId === room.hostSocketId ? { isHost: true } : {})
        })),
        botVsBot: room.players.length >= 2 && room.players.every(player => player.isBot),
        createdAt: room.createdAt
      })
    }
    return summaries.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }

  getRoom(code: string): ActiveRoom | undefined {
    return this.rooms.get(code.trim().toUpperCase())
  }

  getSocketRoomCode(socketId: string): string | undefined {
    return this.socketToRoom.get(socketId)
  }

  createRoom(input: {
    socketId: string
    nickname: string
    name: string
    game: GameType
    visibility: RoomVisibility
    password?: string
    settings?: Partial<RoomSettings>
  }): { room: ActiveRoom; leftPrevious: RoomLeaveOutcome | null } {
    if (input.game === 'CARO' && input.settings?.turnSeconds === 0) throw new Error('Caro cần thời gian mỗi lượt.')
    if (input.game === 'MEONO' && (input.settings?.mode === 'RANKED' || input.settings?.xuStake || input.settings?.turnSeconds === 0))
      throw new Error('Mèo Nổ chỉ chơi vui, có giới hạn lượt và không đặt Xu.')
    if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
      throw new Error('Hệ thống đang đạt giới hạn số phòng hoạt động. Vui lòng thử lại sau.')
    }
    const leftPrevious = this.leaveRoom(input.socketId)
    const now = new Date().toISOString()
    const code = this.generateUniqueCode()
    const room: ActiveRoom = {
      id: randomUUID(),
      lastActiveAt: Date.now(),
      version: 0,
      settings: {
        locked: false,
        allowSpectators: true,
        readyRequired: false,
        turnSeconds: 30,
        timeSeconds: 300,
        increment: 0,
        mode: 'CASUAL',
        ...(input.game === 'CHESS' ? CHESS_CASUAL_DEFAULT : {}),
        ...(input.game === 'XIANGQI' ? { ...XIANGQI_CASUAL_DEFAULT, xiangqiVariant: 'OPEN' as const } : {}),
        ...input.settings
      },
      passwordHash: input.password ? hashRoomPassword(input.password) : undefined,
      spectators: [],
      chessState: null,
      unoState: null,
      code,
      name: input.name,
      game: input.game,
      visibility: input.visibility,
      status: 'WAITING',
      maxPlayers: MAX_PLAYERS_BY_GAME[input.game],
      hostSocketId: input.socketId,
      players: [
        {
          socketId: input.socketId,
          nickname: input.nickname,
          joinedAt: now
        }
      ],
      messages: [],
      caroState: null,
      pictionaryState: null,
      createdAt: now
    }
    setBoardClockDefault(room, input.settings)
    configureUnoTable(room)
    normalizeXuStake(room)
    if (room.game !== 'CHESS' || room.settings?.mode !== 'RANKED') delete room.settings?.chessPool
    if (room.game !== 'XIANGQI') delete room.settings?.xiangqiVariant
    if (room.game === 'XIANGQI' && room.settings?.mode === 'RANKED') Object.assign(room.settings, { timeSeconds: XIANGQI_RANKED.seconds, increment: 0, turnSeconds: 60 })
    this.rooms.set(code, room)
    this.socketToRoom.set(input.socketId, code)
    return { room, leftPrevious }
  }

  joinRoom(input: {
    socketId: string
    nickname: string
    code: string
    password?: string
    spectator?: boolean
    accountId?: string
  }):
    | { ok: true; room: ActiveRoom; leftPrevious: RoomLeaveOutcome | null }
    | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) {
      if (this.expiredCodes.has(normalizedCode)) {
        return { ok: false, error: 'Mã phòng đã hết hiệu lực.' }
      }
      return { ok: false, error: 'Mã phòng không tồn tại hoặc đã hết hiệu lực.' }
    }

    if (this.socketToRoom.get(input.socketId) === normalizedCode)
      return { ok: true, room, leftPrevious: null }
    if (input.accountId && room.kickedAccountIds?.includes(input.accountId))
      return { ok: false, error: 'Bạn đã bị quản trị viên mời ra khỏi phòng này.' }
    if (room.virtualRetiring) return { ok: false, error: 'Phòng đang chờ đóng.' }
    if (room.settings?.locked && !(input.spectator && room.matchmakingManaged && room.settings.allowSpectators))
      return { ok: false, error: 'Phòng đang bị khóa.' }
    if (room.passwordHash && !verifyRoomPassword(input.password ?? '', room.passwordHash))
      return { ok: false, error: 'Mật khẩu phòng không đúng.' }
    if (input.spectator) {
      if (!room.settings?.allowSpectators || (room.spectators?.length ?? 0) >= 20)
        return { ok: false, error: 'Không thể vào xem phòng này.' }
      if (this.socketToRoom.get(input.socketId) === normalizedCode)
        return { ok: true, room, leftPrevious: null }
      const leftPrevious = this.leaveRoom(input.socketId)
      room.spectators ??= []
      room.spectators.push({
        socketId: input.socketId,
        nickname: input.nickname,
        joinedAt: new Date().toISOString()
      })
      this.socketToRoom.set(input.socketId, normalizedCode)
      return { ok: true, room, leftPrevious }
    }
    const joinsRunningGame = Boolean(
      room.status === 'PLAYING' && room.game === 'PICTIONARY' && room.pictionaryState &&
        room.settings?.mode !== 'RANKED' && !room.matchmakingManaged
    )
    if (room.status !== 'WAITING' && !joinsRunningGame) {
      return { ok: false, error: 'Ván chơi đã bắt đầu, không thể tham gia lúc này.' }
    }

    const existingMember = room.players.find((player) => player.socketId === input.socketId)
    if (existingMember) {
      existingMember.nickname = input.nickname
      return { ok: true, room, leftPrevious: null }
    }

    if (room.players.length >= room.maxPlayers) {
      return { ok: false, error: 'Phòng đã đầy.' }
    }

    const normalizedNickname = input.nickname.toLocaleLowerCase('vi-VN')
    const duplicateName = room.players.some(
      (player) => player.nickname.toLocaleLowerCase('vi-VN') === normalizedNickname
    )
    if (duplicateName) {
      return { ok: false, error: 'Nickname này đã được dùng trong phòng.' }
    }

    const leftPrevious = this.leaveRoom(input.socketId)
    // Keep a full ready window for a player who joined near the end of a virtual listing.
    if (room.virtualRoom) room.virtualExpiresAt = Math.max(room.virtualExpiresAt ?? 0, Date.now() + 5 * 60000)
    if (room.game === 'UNO' && room.players.length === 2) clearRoomStake(room)
    room.players.push({
      socketId: input.socketId,
      nickname: input.nickname,
      joinedAt: new Date().toISOString()
    })
    this.socketToRoom.set(input.socketId, normalizedCode)
    // After the last round there is nothing to add to; the newcomer plays from the next game.
    if (joinsRunningGame && room.pictionaryState!.status !== 'FINISHED') {
      room.pictionaryState = pictionaryEngine.addPlayer(room.pictionaryState!, { socketId: input.socketId, nickname: input.nickname })
      this.systemMessage(room, input.nickname + ' vào giữa ván và sẽ vẽ ở lượt cuối.')
    }
    return { ok: true, room, leftPrevious }
  }

  leaveRoom(socketId: string, reason = 'LEFT_ROOM'): RoomLeaveOutcome | null {
    const code = this.socketToRoom.get(socketId)
    if (!code) return null
    this.socketToRoom.delete(socketId)

    const room = this.rooms.get(code)
    if (!room) return null

    const leaving = [...room.players, ...(room.spectators ?? [])].find(
      (player) => player.socketId === socketId
    )
    const wasPlayer = room.players.some((player) => player.socketId === socketId)
    // The runtime owns settlement from the pre-departure snapshot. A replacement
    // player must never inherit the old pair's escrow or match identity.
    const playingUno = wasPlayer && room.unoState?.status === 'PLAYING'
    const playingMeo = wasPlayer && room.meoState && room.meoState.core.phase.t !== 'over'
    if (playingMeo && room.meoState) {
      leaveMeo(room.meoState, socketId)
      if (room.meoState.core.phase.t === 'over') room.finishReason = reason
    }
    if (wasPlayer && room.xuStakeId && !playingUno) clearRoomStake(room)
    room.players = room.players.filter((player) => player.socketId !== socketId)
    room.spectators = room.spectators?.filter((player) => player.socketId !== socketId)
    if (wasPlayer && room.game === 'UNO' && room.players.length === 2 && room.settings?.xuStake) {
      for (const player of room.players) if (!player.isBot) player.ready = false
      this.systemMessage(room, `Bàn còn 2 người. Ván tiếp theo có mức đặt ${room.settings.xuStake} Xu mỗi người.`)
    }
    if (playingUno && room.unoState && leaving) {
      room.unoDepartedPlayers ??= []
      room.unoDepartedPlayers.push({ ...leaving, connected: false })
      room.unoState.departedSocketIds.push(socketId)
      if (room.players.length === 1) {
        room.unoState = finishUnoGame(room.unoState, room.players[0].socketId)
        room.finishReason = reason
      } else if (room.players.length > 1) this.tickUnoRoom(room)
      updateMatchScore(room)
    }
    if (room.players.length === 0 || (wasPlayer && room.players.every((player) => player.isBot))) {
      for (const member of [...room.players, ...(room.spectators ?? [])]) this.socketToRoom.delete(member.socketId)
      this.rooms.delete(code)
      this.expiredCodes.add(code)
      if (this.expiredCodes.size > MAX_EXPIRED_CODES) {
        const oldest = this.expiredCodes.values().next().value
        if (oldest) this.expiredCodes.delete(oldest)
      }
      return { code }
    }

    if (room.hostSocketId === socketId) {
      room.hostSocketId = (room.players.find((player) => !player.isBot) ?? room.players[0]).socketId
    }
    const goesOn = wasPlayer && this.pictionaryContinuesWithout(room, socketId)
    if (goesOn) {
      this.removeFromPictionary(room, socketId)
    } else if (room.status === 'PLAYING' && wasPlayer && !playingUno && !playingMeo) {
      delete room.meoState
      room.status = 'WAITING'
      delete room.matchId
      delete room.ratingResults
      delete room.finishReason
      room.caroState = null
      room.pictionaryState = null
      room.chessState = null
      room.xiangqiState = null
      room.unoState = null
      delete room.unoDepartedPlayers
      xiangqiVaults.delete(room)
    }
    this.systemMessage(
      room,
      (leaving?.nickname ?? 'Một người chơi') +
        ' đã rời phòng. Chủ phòng: ' +
        (room.players.find((player) => player.socketId === room.hostSocketId)?.nickname ?? '') +
        (goesOn ? '. Ván vẫn tiếp tục.' : '')
    )
    return { code, updatedRoom: room }
  }

  /** A casual Pictionary game survives a departure while at least two players stay; ranked does not. */
  pictionaryContinuesWithout(room: ActiveRoom, leaverId: string) {
    const state = room.pictionaryState
    return Boolean(
      room.game === 'PICTIONARY' &&
        room.settings?.mode !== 'RANKED' &&
        room.status === 'PLAYING' &&
        state &&
        state.status !== 'FINISHED' &&
        room.players.filter((player) => player.socketId !== leaverId && state.scores[player.socketId]).length >= 2
    )
  }

  private removeFromPictionary(room: ActiveRoom, leaverId: string) {
    const wasDrawing = room.pictionaryState!.drawerSocketId === leaverId
    const state = pictionaryEngine.removePlayer(room.pictionaryState!, leaverId)
    const present = room.players.filter((player) => player.connected !== false).map((player) => player.socketId)
    room.pictionaryState =
      wasDrawing || pictionaryEngine.everyoneGuessed(state, present)
        ? pictionaryEngine.endCurrentRound(state).nextState
        : state
  }

  startGame(input: {
    socketId: string
    code: string
  }):
    | { ok: true; game: 'CHESS'; room: ActiveRoom; chessState: ChessState }
    | { ok: true; game: 'XIANGQI'; room: ActiveRoom; xiangqiState: XiangqiState }
    | { ok: true; game: 'CARO'; room: ActiveRoom; caroState: CaroGameState }
    | { ok: true; game: 'PICTIONARY'; room: ActiveRoom; pictionaryState: PictionaryGameState }
    | { ok: true; game: 'UNO'; room: ActiveRoom; unoState: UnoGameState }
    | { ok: true; game: 'MEONO'; room: ActiveRoom }
    | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) {
      return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode || !room.players.some(player => player.socketId === input.socketId)) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.hostSocketId !== input.socketId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu ván chơi.' }
    }
    if (room.matchmakingManaged && room.matchId)
      return { ok: false, error: 'Hãy tìm trận xếp hạng mới để ghép đối thủ theo Elo hiện tại.' }
    if (room.virtualRetiring && room.matchId) return { ok: false, error: 'Phòng sắp đóng. Hãy chọn phòng mới để chơi tiếp.' }

    if (
      room.status === 'PLAYING' &&
      ((room.caroState && !room.caroState.winner) ||
        (room.meoState && room.meoState.core.phase.t !== 'over') ||
        room.pictionaryState?.status === 'DRAWING' ||
        (room.chessState && !room.chessState.winner) ||
        (room.xiangqiState && !room.xiangqiState.winner) ||
        (room.unoState && room.unoState.status === 'PLAYING'))
    )
      return { ok: false, error: 'Ván đang diễn ra.' }
    const readyRematch =
      room.game === 'PICTIONARY' && room.settings?.mode !== 'RANKED' && room.pictionaryState?.status === 'FINISHED' &&
      room.players.some((player) => player.socketId === input.socketId && player.ready) &&
      room.players.filter((player) => player.ready).length >= PICTIONARY_MIN_PLAYERS
    if (
      !readyRematch &&
      (Boolean(room.matchId) || room.settings?.readyRequired || room.settings?.mode === 'RANKED') &&
      room.players.some(
        (player) =>
          !player.ready &&
          !player.isBot &&
          (Boolean(room.matchId) || player.socketId !== room.hostSocketId)
      )
    )
      return { ok: false, error: 'Chờ tất cả người chơi sẵn sàng.' }
    if (room.players.some((player) => player.connected === false))
      return { ok: false, error: 'Có người chơi đang mất kết nối.' }
    if (
      room.settings?.mode === 'RANKED' &&
      room.players.some((player) => player.isBot
         ? !(['CHESS', 'XIANGQI'].includes(room.game) && room.matchmakingManaged && player.botProfileId)
        : !player.registered)
    )
      return { ok: false, error: 'Chế độ xếp hạng cần tài khoản và không cho bot tham gia.' }
    const required = room.game === 'PICTIONARY' ? 3 : 2
    if (room.game === 'MEONO' && (room.players.length > 5 || room.settings?.mode === 'RANKED' || room.settings?.xuStake))
      return { ok: false, error: 'Mèo Nổ chỉ chơi vui từ 2 đến 5 người.' }
    if (room.players.length < required) return { ok: false, error: 'Chưa đủ người để bắt đầu ván.' }
    if (room.game === 'UNO' && room.settings?.mode === 'RANKED' && room.players.length !== 4)
      return { ok: false, error: 'MỘT! xếp hạng cần đúng 4 người chơi.' }
    if (
      room.settings?.mode === 'RANKED' &&
      new Set(room.players.map((player) => player.isBot ? player.botProfileId : player.accountId)).size !== room.players.length
    )
      return { ok: false, error: 'Chế độ xếp hạng cần các tài khoản khác nhau.' }
    if (
      room.settings?.mode === 'RANKED' &&
      room.game !== 'PICTIONARY' &&
      (room.settings.timeSeconds ?? 300) < 0
    )
      return { ok: false, error: 'Chế độ xếp hạng cần đồng hồ tổng thời gian.' }
    if (room.settings?.mode !== 'RANKED' && room.players.some(player => player.isBot && !player.ready && player.botReadyAt !== undefined && Date.now() < player.botReadyAt))
      return { ok: false, error: 'Bot đang chuẩn bị, chờ bot sẵn sàng…' }
    if (xuStakeRequired(room)) {
      if (!room.xuLocked)
        return { ok: false, error: 'Cần cả hai người chơi đặt Xu trước khi bắt đầu ván chơi thường.' }
      room.xuLocked = false // consumed by this match; a rematch must escrow again
      if (room.settings) room.settings.xuAcceptedBy = []
    }
    const sittingOut = new Set(readyRematch ? room.players.filter((player) => !player.ready && !player.isBot).map((player) => player.socketId) : [])
    updateMatchScore(room)
    const startsAt = Date.now() + 3000
    for (const player of room.players) player.ready = Boolean(player.isBot)
    room.finishReason = undefined
    room.ratingResults = undefined
    room.matchId = randomUUID()
    room.actions = []
    delete room.unoDepartedPlayers
    room.xiangqiState = null
    room.unoState = null
    xiangqiVaults.delete(room)
    if (room.game === 'MEONO') {
      room.status = 'PLAYING'
      room.meoState = startMeo(room.players, startsAt, room.settings?.turnSeconds)
      return { ok: true, game: 'MEONO', room }
    }
    if (room.game === 'XIANGQI') {
      if (room.settings?.mode === 'RANKED') Object.assign(room.settings, { timeSeconds: 1200, increment: 0, turnSeconds: 60 })
      const red = randomInt(2), black = 1 - red
      const { state, vault } = startXiangqi(
        { r: room.players[red], b: room.players[black] }, room.settings?.xiangqiVariant ?? 'OPEN',
        room.settings?.timeSeconds ?? 1200, room.settings?.increment ?? 0, room.settings?.turnSeconds ?? XIANGQI_CASUAL_DEFAULT.turnSeconds, startsAt)
      room.xiangqiState = state
      xiangqiVaults.set(room, vault)
      room.chessState = null; room.caroState = null; room.pictionaryState = null; room.unoState = null
      room.status = 'PLAYING'
      updateMatchScore(room)
      return { ok: true, game: 'XIANGQI', room, xiangqiState: state }
    }
    if (room.game === 'CHESS') {
      const preset = room.settings?.chessPool ? CHESS_POOLS[room.settings.chessPool] : undefined
      if (preset && room.settings) {
        room.settings.timeSeconds = preset.seconds
        room.settings.increment = preset.increment
        room.settings.turnSeconds = preset.turnSeconds
      }
      if (room.players.length !== 2)
        return { ok: false, error: 'Cần đủ 2 người chơi để bắt đầu cờ vua.' }
      room.chessState = startChess(
        { w: room.players[0], b: room.players[1] },
        preset?.seconds ?? room.settings?.timeSeconds ?? CHESS_CASUAL_DEFAULT.timeSeconds,
        preset?.increment ?? room.settings?.increment ?? 0,
        preset?.turnSeconds ?? room.settings?.turnSeconds ?? CHESS_CASUAL_DEFAULT.turnSeconds,
        startsAt,
        'LOSS'
      )
      room.caroState = null
      room.pictionaryState = null
      room.unoState = null
      room.status = 'PLAYING'
      updateMatchScore(room)
      return { ok: true, game: 'CHESS', room, chessState: room.chessState }
    }
    room.chessState = null
    if (room.game === 'CARO') {
      if (room.players.length < 2) {
        return { ok: false, error: 'Cần đủ 2 người chơi để bắt đầu Caro.' }
      }
      const [first, second] = room.players
      const caroState = caroEngine.onStart({
        X: { socketId: first.socketId, nickname: first.nickname },
        O: { socketId: second.socketId, nickname: second.nickname }
      })
      room.status = 'PLAYING'
      caroState.turnSeconds = room.settings?.turnSeconds ?? 30
      caroState.startsAt = startsAt
      caroState.turnDeadlineAt = startsAt + caroState.turnSeconds * 1000
      if ((room.settings?.timeSeconds ?? 300) > 0)
        caroState.clock = {
          remaining: {
            X: (room.settings?.timeSeconds ?? 300) * 1000,
            O: (room.settings?.timeSeconds ?? 300) * 1000
          },
          lastTick: startsAt,
          incrementMs: (room.settings?.increment ?? 0) * 1000
        }
      room.caroState = caroState
      updateMatchScore(room)
      room.pictionaryState = null
      room.unoState = null
      return { ok: true, game: 'CARO', room, caroState: caroEngine.getPublicState(caroState) }
    }

    if (room.game === 'UNO') {
      const unoState = startUno(
        room.players.map((player) => ({ socketId: player.socketId, nickname: player.nickname })),
        { startsAt, turnSeconds: room.settings?.turnSeconds ?? UNO_TURN_SECONDS }
      )
      room.status = 'PLAYING'
      room.caroState = null
      room.pictionaryState = null
      room.unoState = unoState
      updateMatchScore(room)
      return { ok: true, game: 'UNO', room, unoState }
    }

    if (room.players.length < PICTIONARY_MIN_PLAYERS) {
      return {
        ok: false,
        error: `Cần ít nhất ${PICTIONARY_MIN_PLAYERS} người chơi để bắt đầu vẽ đoán chữ.`
      }
    }
    const pictionaryState = pictionaryEngine.onStart(
      room.players
        .filter((player) => !sittingOut.has(player.socketId))
        .map((player) => ({ socketId: player.socketId, nickname: player.nickname })),
      {
        // A chosen topic wins over the difficulty level.
        words: getWordPack(room.settings?.wordSetKey) ?? (room.settings?.pictionaryLevel ? wordsForLevel(room.settings.pictionaryLevel) : undefined),
        seconds: room.settings?.roundSeconds,
        laps: room.settings?.pictionaryLaps,
        avoid: room.pictionaryState?.usedWords
      }
    )
    room.status = 'PLAYING'
    room.caroState = null
    room.pictionaryState = pictionaryState
    room.unoState = null
    return { ok: true, game: 'PICTIONARY', room, pictionaryState }
  }

  applyCaroMove(input: {
    socketId: string
    code: string
    row: number
    col: number
  }): { ok: true; room: ActiveRoom; caroState: CaroGameState } | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) {
      return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.status !== 'PLAYING' || !room.caroState) {
      return { ok: false, error: 'Ván Caro chưa được bắt đầu.' }
    }
    if (!room.players.some(player => player.socketId === input.socketId))
      return { ok: false, error: 'Khán giả không được đi cờ.' }

    if (room.caroState.winner) return { ok: false, error: 'Ván Caro đã kết thúc.' }
    if (Date.now() < (room.caroState.startsAt ?? 0))
      return { ok: false, error: 'Đang đếm ngược. Sẵn sàng nhé!' }
    this.tickCaroRoom(room)
    if (room.caroState.winner)
      return { ok: true, room, caroState: caroEngine.getPublicState(room.caroState) }
    const mover = room.caroState.currentTurn
    const result = caroEngine.onAction(room.caroState, input.socketId, {
      row: input.row,
      col: input.col
    })
    if (!result.ok) return result

    if (result.state.clock) {
      result.state.clock.remaining[mover] += result.state.clock.incrementMs
      result.state.clock.lastTick = Date.now()
    }
    result.state.turnSeconds ??= room.settings?.turnSeconds ?? 30
    result.state.turnDeadlineAt = Date.now() + result.state.turnSeconds * 1000
    this.recordAction(room, input.socketId, 'caro:move', { row: input.row, col: input.col })
    room.caroState = result.state
    return { ok: true, room, caroState: caroEngine.getPublicState(result.state) }
  }

  tickUnoRoom(room: ActiveRoom): boolean {
    if (!room.unoState || room.unoState.status === 'FINISHED') return false
    const before = JSON.stringify({
      current: unoCurrentSocketId(room.unoState),
      window: room.unoState.unoWindow,
      winner: room.unoState.winnerSocketId,
      last: room.unoState.lastAction
    })
    room.unoState = tickUno(room.unoState, { inactive: unoSkippedSeats(room) })
    const after = JSON.stringify({
      current: unoCurrentSocketId(room.unoState),
      window: room.unoState.unoWindow,
      winner: room.unoState.winnerSocketId,
      last: room.unoState.lastAction
    })
    return before !== after
  }

  tickUnoGames() {
    const changed: ActiveRoom[] = []
    for (const room of this.rooms.values())
      if (room.unoState?.status === 'PLAYING' && this.tickUnoRoom(room)) changed.push(room)
    return changed
  }

  applyUnoAction(input: {
    socketId: string
    code: string
    action: UnoAction
  }): { ok: true; room: ActiveRoom; unoState: UnoGameState } | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode)
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    if (room.status !== 'PLAYING' || !room.unoState)
      return { ok: false, error: 'Ván MỘT! chưa được bắt đầu.' }
    if (!room.players.some(player => player.socketId === input.socketId))
      return { ok: false, error: 'Khán giả không được đánh bài.' }
    this.tickUnoRoom(room)
    if (room.unoState.status === 'FINISHED') return { ok: false, error: 'Ván MỘT! đã kết thúc.' }
    const result = unoOnAction(room.unoState, input.socketId, input.action, { inactive: unoSkippedSeats(room) })
    if (!result.ok) return result
    room.unoState = result.state
    this.recordAction(room, input.socketId, 'uno:action', input.action)
    updateMatchScore(room)
    return { ok: true, room, unoState: result.state }
  }

  applyPictionaryStroke(input: {
    socketId: string
    code: string
    stroke: DrawStroke
  }): { ok: true; room: ActiveRoom; stroke: DrawStroke } | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.status !== 'PLAYING' || !room.pictionaryState) {
      return { ok: false, error: 'Ván vẽ đoán chữ chưa được bắt đầu.' }
    }

    const result = pictionaryEngine.onAction(room.pictionaryState, input.socketId, {
      type: 'stroke',
      stroke: input.stroke
    })
    if (!result.ok) return result
    room.pictionaryState = result.state
    return { ok: true, room, stroke: input.stroke }
  }

  clearPictionaryCanvas(input: { socketId: string; code: string }) {
    return this.drawerCommand(input, { type: 'clear' })
  }

  undoPictionaryStroke(input: { socketId: string; code: string }) {
    return this.drawerCommand(input, { type: 'undo' })
  }

  choosePictionaryWord(input: { socketId: string; code: string; word: string }) {
    return this.drawerCommand(input, { type: 'choose', word: input.word })
  }

  /** The finished drawings, for anyone at the table once the game is over. */
  pictionaryDrawings(input: { socketId: string; code: string }) {
    const code = input.code.trim().toUpperCase()
    const room = this.rooms.get(code)
    if (!room || this.socketToRoom.get(input.socketId) !== code) {
      return { ok: false as const, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.pictionaryState?.status !== 'FINISHED') {
      return { ok: false as const, error: 'Chỉ xem lại được khi ván đã kết thúc.' }
    }
    return { ok: true as const, drawings: room.pictionaryState.gallery ?? [] }
  }

  private drawerCommand(
    input: { socketId: string; code: string },
    action: PictionaryAction
  ): { ok: true; room: ActiveRoom } | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.status !== 'PLAYING' || !room.pictionaryState) {
      return { ok: false, error: 'Ván vẽ đoán chữ chưa được bắt đầu.' }
    }

    const result = pictionaryEngine.onAction(room.pictionaryState, input.socketId, action)
    if (!result.ok) return result
    room.pictionaryState = result.state
    return { ok: true, room }
  }

  submitPictionaryGuess(input: { socketId: string; code: string; text: string }):
    | {
        ok: true
        room: ActiveRoom
        correct: boolean
        pointsEarned: number
        chatMessage: ChatMessage
        /** The wrong guess contains the answer, so only its sender may see it. */
        hidden: boolean
        /** A near miss: also kept to its sender, who is told they are close. */
        close: boolean
        /** Present when this guess was the last one missing and closed the round. */
        roundEnd?: {
          revealedWord: string
          finished: boolean
          nextDrawerNickname: string | null
          scoreboard: ScoreEntry[]
        }
      }
    | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (room.status !== 'PLAYING' || !room.pictionaryState) {
      return { ok: false, error: 'Ván vẽ đoán chữ chưa được bắt đầu.' }
    }
    const sender = room.players.find((player) => player.socketId === input.socketId)
    if (!sender) return { ok: false, error: 'Bạn không thuộc phòng này.' }

    const result = pictionaryEngine.onAction(room.pictionaryState, input.socketId, {
      type: 'guess',
      text: input.text
    })
    if (!result.ok) return result

    room.pictionaryState = result.state
    const correct = Boolean(result.correct)
    const pointsEarned = result.pointsEarned ?? 0

    // Never leak the secret answer into the shared room chat when the guess is correct
    const chatMessage: ChatMessage = correct
      ? {
          id: randomUUID(),
          senderSocketId: 'system',
          nickname: 'Hệ thống',
          text: `${sender.nickname} đã đoán đúng từ khóa! (+${pointsEarned} điểm)`,
          sentAt: new Date().toISOString()
        }
      : {
          id: randomUUID(),
          senderSocketId: sender.socketId,
          nickname: sender.nickname,
          text: filterChatText(input.text.trim()),
          sentAt: new Date().toISOString()
        }

    // Spaces are ignored so "conmeo" cannot slip the answer past the check.
    const compact = (value: string) => normalizeVietnamese(value).replace(/ /g, '')
    const hidden = !correct && compact(input.text).includes(compact(room.pictionaryState.secretWord))
    const close = !correct && !hidden && isCloseGuess(input.text, room.pictionaryState.secretWord)
    if (!hidden && !close) {
      room.messages.push(chatMessage)
      if (room.messages.length > MAX_CHAT_HISTORY) {
        room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY)
      }
    }

    const present = room.players.filter((player) => player.connected !== false).map((player) => player.socketId)
    let roundEnd
    if (correct && pictionaryEngine.everyoneGuessed(room.pictionaryState, present)) {
      const { nextState, ...outcome } = pictionaryEngine.endCurrentRound(room.pictionaryState)
      room.pictionaryState = nextState
      roundEnd = outcome
    }

    return { ok: true, room, correct, pointsEarned, chatMessage: { ...chatMessage }, hidden, close, roundEnd }
  }

  endPictionaryRound(input: { socketId: string; code: string }):
    | {
        ok: true
        room: ActiveRoom
        revealedWord: string
        finished: boolean
        nextDrawerNickname: string | null
        scoreboard: ScoreEntry[]
      }
    | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    if (this.socketToRoom.get(input.socketId) !== normalizedCode) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }
    if (
      room.status !== 'PLAYING' ||
      !room.pictionaryState ||
      room.pictionaryState.status !== 'DRAWING'
    ) {
      return { ok: false, error: 'Ván vẽ đoán chữ chưa được bắt đầu.' }
    }
    const canEnd =
      room.hostSocketId === input.socketId || room.pictionaryState.drawerSocketId === input.socketId
    if (!canEnd) {
      return { ok: false, error: 'Chỉ chủ phòng hoặc người vẽ mới được kết thúc vòng.' }
    }

    const outcome = pictionaryEngine.endCurrentRound(room.pictionaryState)
    room.pictionaryState = outcome.nextState
    return {
      ok: true,
      room,
      revealedWord: outcome.revealedWord,
      finished: outcome.finished,
      nextDrawerNickname: outcome.nextDrawerNickname,
      scoreboard: outcome.scoreboard
    }
  }

  /** Seconds the current turn has sat with a blank board, if that is now too long. */
  isPictionaryDrawerIdle(room: ActiveRoom, now = Date.now()) {
    const state = room.pictionaryState
    if (room.status !== 'PLAYING' || state?.status !== 'DRAWING' || state.drawn) return false
    const opened = Date.parse(state.roundEndsAt) - state.roundDurationSec * 1000
    const offline = room.players.find((player) => player.socketId === state.drawerSocketId)?.connected === false
    return now - opened >= (offline ? PICTIONARY_OFFLINE_SECONDS : PICTIONARY_IDLE_SECONDS) * 1000
  }

  skipIdlePictionaryRoom(code: string, now = Date.now()) {
    const room = this.getRoom(code)
    if (!room || !this.isPictionaryDrawerIdle(room, now)) return null
    const name = room.pictionaryState!.drawerNickname
    const offline = room.players.find((player) => player.socketId === room.pictionaryState!.drawerSocketId)?.connected === false
    const result = this.endPictionaryRound({ socketId: room.hostSocketId, code })
    if (!result.ok) return null
    this.systemMessage(result.room, `${name} ${offline ? 'mất kết nối' : 'chưa vẽ'}, chuyển sang lượt sau.`)
    return result
  }

  expirePictionaryRounds(now = Date.now()) {
    const outcomes = []
    for (const room of this.rooms.values()) {
      if (room.status !== 'PLAYING' || room.pictionaryState?.status !== 'DRAWING') continue
      if (Date.parse(room.pictionaryState.roundEndsAt) > now) continue
      const outcome = this.endPictionaryRound({ socketId: room.hostSocketId, code: room.code })
      if (outcome.ok) outcomes.push(outcome)
    }
    return outcomes
  }
  expirePictionaryRoom(code: string, now = Date.now()) {
    const room = this.getRoom(code)
    if (!room || room.status !== 'PLAYING' || room.pictionaryState?.status !== 'DRAWING' || Date.parse(room.pictionaryState.roundEndsAt) > now) return null
    const result = this.endPictionaryRound({ socketId: room.hostSocketId, code })
    return result.ok ? result : null
  }

  prepareChatMessage(input: {
    socketId: string
    code: string
    text: string
  }): { ok: true; message: ChatMessage; room: ActiveRoom } | { ok: false; error: string } {
    const normalizedCode = input.code.trim().toUpperCase()
    const room = this.rooms.get(normalizedCode)
    if (!room) {
      return { ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' }
    }

    const activeCode = this.socketToRoom.get(input.socketId)
    const sender = [...room.players, ...(room.spectators ?? [])].find(
      (player) => player.socketId === input.socketId
    )
    if (sender?.muted) return { ok: false, error: 'Bạn đang bị tắt chat trong phòng.' }
    if (activeCode !== normalizedCode || !sender) {
      return { ok: false, error: 'Bạn không thuộc phòng này.' }
    }

    const trimmed = input.text.trim()
    if (!trimmed) {
      return { ok: false, error: 'Tin nhắn không được để trống.' }
    }

    // Prevent leaking the Pictionary secret word via regular chat during an active drawing round
    if (
      room.pictionaryState &&
      room.pictionaryState.status === 'DRAWING' &&
      normalizeVietnamese(trimmed).includes(normalizeVietnamese(room.pictionaryState.secretWord))
    ) {
      return {
        ok: false,
        error: 'Hãy dùng ô đoán từ khóa để trả lời, không tiết lộ đáp án vào khung chat chung.'
      }
    }

    const message: ChatMessage = {
      id: randomUUID(),
      senderSocketId: sender.socketId,
      nickname: sender.nickname,
      text: filterChatText(trimmed),
      sentAt: new Date().toISOString()
    }
    return { ok: true, message, room }
  }

  commitChatMessage(room: ActiveRoom, message: ChatMessage) {
    if (room.messages.some((item) => item.id === message.id)) return
    room.messages.push(message)
    if (room.messages.length > MAX_CHAT_HISTORY) {
      room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY)
    }
  }

  addChatMessage(input: { socketId: string; code: string; text: string }) {
    const result = this.prepareChatMessage(input)
    if (result.ok) this.commitChatMessage(result.room, result.message)
    return result
  }

  private botReadyDelay() {
    return Date.now() + 1000 + Math.floor(Math.random() * 1500)
  }
  addBot(room: ActiveRoom, difficulty: 'easy' | 'medium' | 'hard') {
    if (room.status !== 'WAITING' || room.players.length >= room.maxPlayers)
      throw new Error('Phòng đã đầy hoặc đang chơi.')
    if (room.game === 'UNO' && room.players.length === 2) clearRoomStake(room)
    const bot = {
      socketId: 'bot-' + randomUUID(),
      nickname: randomPlayerName(room.players),
      joinedAt: new Date().toISOString(),
      isBot: true,
      difficulty,
      ready: false,
      botReadyAt: this.botReadyDelay(),
      connected: true,
      avatarPath: randomDefaultAvatarPath(room.players.map(player => player.avatarPath))
    }
    room.players.push(bot)
    this.socketToRoom.set(bot.socketId, room.code)
  }
  allRooms() {
    return [...this.rooms.values()]
  }
  addChessBot(room: ActiveRoom, elo: number, profile?: { id: string; name: string; rating: number }) {
    if (room.game !== 'CHESS' || room.status !== 'WAITING' || room.players.length >= 2)
      throw new Error('Không thể thêm bot vào phòng này.')
    if (room.settings?.mode === 'RANKED' && !(room.matchmakingManaged && profile))
      throw new Error('Bot xếp hạng chỉ được hệ thống ghép trận.')
    const bot: PlayerInfo = {
      socketId: 'bot-' + randomUUID(), nickname: randomPlayerName(room.players),
      joinedAt: new Date().toISOString(), isBot: true, botElo: elo,
      botProfileId: profile?.id, rating: profile?.rating ?? elo,
      placementPlayed: 10, ready: room.settings?.mode === 'RANKED', botReadyAt: room.settings?.mode === 'RANKED' ? undefined : this.botReadyDelay(), connected: true,
      avatarPath: profile?.id ? defaultAvatarPath(defaultAvatarForSeed(profile.id)) : randomDefaultAvatarPath(room.players.map(player => player.avatarPath))
    }
    room.players.push(bot)
    this.socketToRoom.set(bot.socketId, room.code)
    return bot
  }
  addXiangqiBot(room: ActiveRoom, elo: number, profile?: { id: string; name: string; rating: number }) {
    if (room.game !== 'XIANGQI' || room.status !== 'WAITING' || room.players.length >= 2)
      throw new Error('Không thể thêm bot vào phòng này.')
    if (room.settings?.mode === 'RANKED' && !(room.matchmakingManaged && profile))
      throw new Error('Bot xếp hạng chỉ được hệ thống ghép trận.')
    const bot: PlayerInfo = {
      socketId: 'bot-' + randomUUID(), nickname: randomPlayerName(room.players),
      joinedAt: new Date().toISOString(), isBot: true, botElo: elo, botProfileId: profile?.id,
      rating: profile?.rating ?? elo, placementPlayed: 10, ready: room.settings?.mode === 'RANKED', botReadyAt: room.settings?.mode === 'RANKED' ? undefined : this.botReadyDelay(), connected: true,
      avatarPath: profile?.id ? defaultAvatarPath(defaultAvatarForSeed(profile.id)) : randomDefaultAvatarPath(room.players.map(player => player.avatarPath))
    }
    room.players.push(bot)
    this.socketToRoom.set(bot.socketId, room.code)
    return bot
  }
  playXiangqi(socketId: string, code: string, from: string, to: string) {
    const room = this.getRoom(code), vault = room && xiangqiVaults.get(room)
    if (!room?.xiangqiState || !vault || this.socketToRoom.get(socketId) !== room.code)
      throw new Error('Bạn không ở trong ván cờ tướng.')
    if (moveXiangqi(room.xiangqiState, vault, socketId, from, to)) {
      const piece = room.xiangqiState.moves.at(-1)!.piece
      this.recordAction(room, socketId, 'xiangqi:move', { from, to, piece })
    }
    return room
  }
  xiangqiBotPosition(room: ActiveRoom) {
    const vault = xiangqiVaults.get(room)
    if (!room.xiangqiState || !vault) throw new Error('Ván cờ tướng không khả dụng.')
    return xiangqiBotPosition(room.xiangqiState, vault)
  }
  tickXiangqiGames() {
    const changed: ActiveRoom[] = []
    for (const room of this.rooms.values()) if (room.xiangqiState && !room.xiangqiState.winner) {
      tickXiangqi(room.xiangqiState)
      if (room.xiangqiState.winner) changed.push(room)
    }
    return changed
  }
  setSecurity(
    socketId: string,
    code: string,
    input: { locked?: boolean; password?: string | null }
  ) {
    const room = this.getRoom(code)
    if (!room || room.hostSocketId !== socketId)
      throw new Error('Chỉ chủ phòng được đổi bảo mật phòng.')
    if (room.matchmakingManaged) throw new Error('Không thay đổi cấu hình phòng ghép trận.')
    room.settings ??= {
      locked: false,
      allowSpectators: true,
      readyRequired: false,
      timeSeconds: 300,
      increment: 0,
      mode: 'CASUAL'
    }
    if (input.locked !== undefined) room.settings.locked = input.locked
    if (input.password !== undefined)
      room.passwordHash = input.password === null ? undefined : hashRoomPassword(input.password)
    return room
  }
  exportState() {
    return this.allRooms().map(room => ({ ...room, xiangqiVault: xiangqiVaults.get(room) }))
  }
  exportRoom(code: string) {
    const room = this.getRoom(code)
    return room ? structuredClone({ ...room, xiangqiVault: xiangqiVaults.get(room) }) : null
  }
  async withDraft<T>(codes: string[], work: () => T | Promise<T>): Promise<T> {
    const rooms = new Map(this.baseRooms), sockets = new Map(this.baseSocketToRoom)
    for (const code of codes) {
      const saved = this.exportRoom(code)
      if (!saved) continue
      const { xiangqiVault, ...room } = saved
      rooms.set(code, room)
      if (xiangqiVault) xiangqiVaults.set(room, xiangqiVault)
    }
    return this.drafts.run({ rooms, sockets, expired: new Set(this.baseExpiredCodes) }, work)
  }
  commitRoom(code: string, saved: ReturnType<LobbyStore['exportRoom']>) {
    const current = this.baseRooms.get(code)
    for (const [socket, roomCode] of this.baseSocketToRoom) if (roomCode === code) this.baseSocketToRoom.delete(socket)
    if (!saved) {
      this.baseRooms.delete(code)
      this.baseExpiredCodes.add(code)
      if (this.baseExpiredCodes.size > MAX_EXPIRED_CODES) this.baseExpiredCodes.delete(this.baseExpiredCodes.values().next().value!)
      return
    }
    this.baseExpiredCodes.delete(code)
    const { xiangqiVault, ...fields } = structuredClone(saved)
    this.ensureBotAvatars(fields)
    const room = current ?? fields
    if (current) {
      for (const key of Object.keys(current)) delete (current as unknown as Record<string, unknown>)[key]
      Object.assign(current, fields)
    }
    this.baseRooms.set(code, room)
    if (xiangqiVault) xiangqiVaults.set(room, xiangqiVault)
    else xiangqiVaults.delete(room)
    for (const member of [...room.players, ...(room.spectators ?? [])]) this.baseSocketToRoom.set(member.socketId, code)
  }
  importState(rooms: Array<ActiveRoom & { xiangqiVault?: XiangqiVault }>) {
    this.rooms.clear()
    this.socketToRoom.clear()
    for (const saved of rooms.slice(0, MAX_ACTIVE_ROOMS)) {
      const { xiangqiVault, ...room } = saved
      if (xiangqiVault) xiangqiVaults.set(room, xiangqiVault)
      this.rooms.set(room.code, room)
      for (const player of [...room.players, ...(room.spectators ?? [])]) {
        player.connected = Boolean(player.isBot)
        this.socketToRoom.set(player.socketId, room.code)
      }
    }
  }
  member(socketId: string) {
    const code = this.socketToRoom.get(socketId),
      room = code ? this.getRoom(code) : undefined
    return room
      ? [...room.players, ...(room.spectators ?? [])].find((player) => player.socketId === socketId)
      : undefined
  }
  reconnect(oldId: string, newId: string) {
    const code = this.socketToRoom.get(oldId),
      room = code ? this.getRoom(code) : undefined
    if (!room) return null
    const replace = (value: unknown): unknown => {
      if (typeof value === 'string') return value === oldId ? newId : value
      if (Array.isArray(value)) return value.map(replace)
      if (value && typeof value === 'object')
        return Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key === oldId ? newId : key, replace(item)])
        )
      return value
    }
    Object.assign(room, replace(room))
    this.socketToRoom.delete(oldId)
    this.socketToRoom.set(newId, room.code)
    const member = this.member(newId)
    if (member) member.connected = true
    this.systemMessage(room, (member?.nickname ?? 'Người chơi') + ' đã kết nối lại.')
    return room
  }
  systemMessage(room: ActiveRoom, text: string) {
    const message = {
      id: randomUUID(),
      senderSocketId: 'system',
      nickname: 'Hệ thống',
      text,
      sentAt: new Date().toISOString()
    }
    this.commitChatMessage(room, message)
    return message
  }
  recordAction(room: ActiveRoom, actor: string, type: string, payload: unknown) {
    room.actions ??= []
    if (room.actions.length < 10000) room.actions.push({ actor, type, payload, at: Date.now() })
  }
  configureRoom(socketId: string, code: string, game: GameType, settings: Partial<RoomSettings>) {
    const room = this.getRoom(code)
    if (!room || room.hostSocketId !== socketId)
      throw new Error('Chỉ chủ phòng được thay đổi cấu hình.')
    if (room.matchmakingManaged) throw new Error('Không thay đổi cấu hình phòng ghép trận.')
    if (game === 'CARO' && settings.turnSeconds === 0) throw new Error('Caro cần thời gian mỗi lượt.')
    if (game === 'MEONO' && ((settings.mode ?? room.settings?.mode) === 'RANKED' || settings.xuStake || settings.turnSeconds === 0))
      throw new Error('Mèo Nổ chỉ chơi vui, có giới hạn lượt và không đặt Xu.')
    if (['CHESS', 'CARO'].includes(game) && (settings.mode ?? room.settings?.mode) === 'RANKED')
      throw new Error('Phòng Cờ vua và Caro chỉ hỗ trợ chơi vui. Hãy dùng tìm trận để đấu xếp hạng.')
    if (
      (room.caroState && !room.caroState.winner) ||
      (room.meoState && room.meoState.core.phase.t !== 'over') ||
      room.pictionaryState?.status === 'DRAWING' || room.pictionaryState?.status === 'ROUND_END' ||
      (room.chessState && !room.chessState.winner) ||
      (room.xiangqiState && !room.xiangqiState.winner) ||
      (room.unoState && room.unoState.status === 'PLAYING')
    )
      throw new Error('Không đổi cấu hình giữa ván.')
    if (game === 'UNO' && (settings.mode ?? room.settings?.mode) === 'RANKED' && (room.players.length > 4 || room.players.some(player => player.isBot)))
      throw new Error('MỘT! xếp hạng chỉ dành cho 4 người chơi thật.')
    if (room.players.length > MAX_PLAYERS_BY_GAME[game])
      throw new Error('Quá nhiều người cho game đã chọn.')
    const previousGame = room.game
    room.game = game
    delete room.matchId
    delete room.ratingResults
    delete room.finishReason
    room.maxPlayers = MAX_PLAYERS_BY_GAME[game]
    room.status = 'WAITING'
    room.caroState = null
    room.pictionaryState = null
    room.chessState = null
    room.xiangqiState = null
    room.unoState = null
    delete room.meoState
    delete room.unoDepartedPlayers
    xiangqiVaults.delete(room)
    room.settings = {
      locked: false,
      allowSpectators: true,
      readyRequired: false,
      timeSeconds: 300,
      increment: 0,
      mode: 'CASUAL',
      turnSeconds: 30,
      ...(game === 'CHESS' ? CHESS_CASUAL_DEFAULT : {}),
      ...(game === 'XIANGQI' ? { ...XIANGQI_CASUAL_DEFAULT, xiangqiVariant: 'OPEN' as const } : {}),
      ...room.settings,
      ...(game === 'CHESS' && previousGame !== 'CHESS' ? CHESS_CASUAL_DEFAULT : {}),
      ...(game === 'XIANGQI' && previousGame !== 'XIANGQI' ? { ...XIANGQI_CASUAL_DEFAULT, xiangqiVariant: 'OPEN' as const } : {}),
      ...(game === 'CARO' && previousGame !== 'CARO' ? { turnSeconds: 30 } : {}),
      ...settings
    }
    setBoardClockDefault(room, settings)
    if (game === 'MEONO') room.settings.turnSeconds = settings.turnSeconds || 30
    configureUnoTable(room)
    normalizeXuStake(room)
    clearRoomStake(room)
    if (game !== 'CHESS' || room.settings.mode !== 'RANKED') delete room.settings.chessPool
    if (game !== 'XIANGQI') delete room.settings.xiangqiVariant
    if (game === 'XIANGQI' && room.settings.mode === 'RANKED') Object.assign(room.settings, { timeSeconds: 1200, increment: 0, turnSeconds: 60 })
    for (const player of room.players) {
      player.ready = false
      player.rating = undefined
      player.placementPlayed = undefined
      if (game === 'XIANGQI' && player.isBot && !player.botProfileId) {
        player.botElo ??= { easy: 500, medium: 1500, hard: 2500 }[player.difficulty ?? 'medium']
      }
    }
    return room
  }
  playChess(socketId: string, code: string, from: string, to: string, promotion?: string) {
    const room = this.getRoom(code)
    if (!room?.chessState || this.socketToRoom.get(socketId) !== room.code || !room.players.some(player => player.socketId === socketId))
      throw new Error('Bạn không ở trong ván cờ vua.')
    const skippedAt = room.chessState.lastSkippedTurn?.at
    try {
      moveChess(room.chessState, socketId, from, to, promotion)
    } finally {
      this.recordChessSkip(room, skippedAt)
    }
    this.recordAction(room, socketId, 'chess:move', { from, to, promotion })
    return room
  }
  private recordChessSkip(room: ActiveRoom, previous?: number) {
    const skipped = room.chessState?.lastSkippedTurn
    if (!skipped || skipped.at === previous) return
    this.recordAction(room, skipped.socketId, 'chess:skip', { automaticMove: skipped.automaticMove })
  }
  tickCaroRoom(room: ActiveRoom) {
    const state = room.caroState
    const now = Date.now()
    if (!state || state.winner || now < (state.startsAt ?? 0)) return
    const mark = state.currentTurn, deadline = state.turnDeadlineAt ?? Infinity
    const totalDeadline = state.clock ? state.clock.lastTick + state.clock.remaining[mark] : Infinity
    if (state.clock) {
      state.clock.remaining[mark] = Math.max(0,
        state.clock.remaining[mark] - Math.max(0, Math.min(now, deadline) - state.clock.lastTick))
      state.clock.lastTick = now
    }
    if (now >= totalDeadline && totalDeadline <= deadline) {
      state.winner = mark === 'X' ? 'O' : 'X'
      room.finishReason = 'TIMEOUT'
      return
    }
    if (now >= deadline) {
      state.lastSkippedTurn = { ...state.players[mark], at: now }
      state.currentTurn = mark === 'X' ? 'O' : 'X'
      state.turnDeadlineAt = now + (state.turnSeconds ?? 30) * 1000
      state.drawOffer = null
      state.undoOffer = null
      this.systemMessage(room, `${state.players[mark].nickname} hết giờ lượt đi. Chuyển lượt cho ${state.players[state.currentTurn].nickname}.`)
    }
  }
  tickCaroGames() {
    const changed: ActiveRoom[] = []
    for (const room of this.rooms.values())
      if (room.caroState && !room.caroState.winner) {
        const turn = room.caroState.currentTurn
        this.tickCaroRoom(room)
        if (room.caroState.winner || room.caroState.currentTurn !== turn) changed.push(room)
      }
    return changed
  }
  tickChessGames() {
    const changed: ActiveRoom[] = []
    for (const room of this.rooms.values())
      if (room.chessState && !room.chessState.winner) {
        const turn = room.chessState.turn
        const skippedAt = room.chessState.lastSkippedTurn?.at
        tickChess(room.chessState)
        this.recordChessSkip(room, skippedAt)
        if (room.chessState.turn !== turn) {
          const skipped = room.chessState.lastSkippedTurn!
          this.systemMessage(room, skipped.automaticMove
            ? `${skipped.nickname} hết giờ. Tự động đi ${skipped.automaticMove} để giải chiếu, chuyển lượt cho đối thủ.`
            : `${skipped.nickname} hết giờ lượt đi. Chuyển lượt cho ${room.chessState.players[room.chessState.turn].nickname}.`)
        }
        if (room.chessState.winner || room.chessState.turn !== turn) changed.push(room)
      }
    return changed
  }
  tickBoardRoom(code: string) {
    const room = this.getRoom(code)
    if (!room) return null
    if (room.meoState) return tickMeo(room.meoState) ? room : null
    if (room.caroState && !room.caroState.winner) {
      const turn = room.caroState.currentTurn
      this.tickCaroRoom(room)
      return room.caroState.winner || room.caroState.currentTurn !== turn ? room : null
    }
    if (room.chessState && !room.chessState.winner) {
      const turn = room.chessState.turn, skippedAt = room.chessState.lastSkippedTurn?.at
      tickChess(room.chessState)
      this.recordChessSkip(room, skippedAt)
      if (room.chessState.turn !== turn) {
        const skipped = room.chessState.lastSkippedTurn!
        this.systemMessage(room, skipped.automaticMove
          ? `${skipped.nickname} hết giờ. Tự động đi ${skipped.automaticMove} để giải chiếu, chuyển lượt cho đối thủ.`
          : `${skipped.nickname} hết giờ lượt đi. Chuyển lượt cho ${room.chessState.players[room.chessState.turn].nickname}.`)
      }
      return room.chessState.winner || room.chessState.turn !== turn ? room : null
    }
    if (room.xiangqiState && !room.xiangqiState.winner) {
      tickXiangqi(room.xiangqiState)
      return room.xiangqiState.winner ? room : null
    }
    if (room.unoState?.status === 'PLAYING') {
      return this.tickUnoRoom(room) ? room : null
    }
    return null
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      let candidate = ''
      for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
        candidate += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]
      }
      if (!this.rooms.has(candidate) && !this.expiredCodes.has(candidate)) {
        return candidate
      }
    }
    throw new Error('Không thể sinh mã phòng mới.')
  }
}

function hashRoomPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 32).toString('hex')
}
function verifyRoomPassword(password: string, hash: string) {
  const [salt, expected] = hash.split(':')
  const actual = scryptSync(password, salt, 32)
  const stored = Buffer.from(expected, 'hex')
  return stored.length === actual.length && timingSafeEqual(actual, stored)
}
