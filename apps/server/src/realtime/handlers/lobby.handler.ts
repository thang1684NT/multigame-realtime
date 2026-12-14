import type { Server, Socket } from 'socket.io'
import { z } from 'zod'
import { CARO_BOARD_SIZE, type CaroGameState } from '../../game-engines/caro/caro.engine.js'
import type { ChessState } from '../../game-engines/chess/chess.engine.js'
import type { XiangqiState } from '@multigame/contracts/xiangqi'
import { unoActionSchema } from '@multigame/contracts/schemas'
import type { UnoPublicState } from '@multigame/contracts/uno'
import {
  pictionaryEngine,
  type DrawStroke,
  type PictionaryPublicState,
  type ScoreEntry
} from '../../game-engines/pictionary/pictionary.engine.js'
import { createPictionaryHintPublisher } from '../pictionary-hints.js'
import type { PictionaryDrawing } from '@multigame/contracts'
import type { ChatRepository } from '../../modules/chat/repositories/chat.repository.js'
import type { PrismaClient } from '@prisma/client'
import { XuService } from '../../modules/xu/xu.service.js'
import { fundRoom } from '../../modules/rooms/services/room-escrow.service.js'
import { virtualJoinError, virtualJoinTerms } from '../../modules/rooms/services/virtual-join-terms.js'
import { outcome, persistMatch } from '../../modules/games/services/match-result.service.js'
import { XU_DEFAULT_STAKE } from '../../modules/xu/xu.constants.js'
import {
  LobbyStore,
  serializeRoomForSocket,
  xuStakeApplicable,
  type ActiveRoom,
  type ChatMessage,
  type PublicActiveRoom,
  type PublicRoomSummary,
  type RoomLeaveOutcome
} from '../../modules/rooms/services/room.service.js'
import { deferredIo, registerRoomListener } from '../room-runtime.js'
import { getLobbyPublisher } from '../lobby-publisher.js'
import { sendAck } from '../events/ack.js'
import { createRoomSchema, joinRoomSchema, roomCodeSchema } from '../events/room.schemas.js'
import { SocketRateLimiter } from '../socket-rate-limiter.js'
import { realtimeMetrics } from '../../infrastructure/observability/realtime.metrics.js'

export { MIN_NICKNAME_LENGTH, MAX_NICKNAME_LENGTH, MAX_ROOM_NAME_LENGTH } from '../events/room.schemas.js'
export const MAX_CHAT_MESSAGE_LENGTH = 300
export const MAX_STROKE_BATCH_POINTS = 200

const sendChatSchema = z.strictObject({
  code: roomCodeSchema,
  clientMessageId: z.string().uuid().optional(),
  text: z
    .string({ error: 'Tin nhắn không được để trống.' })
    .trim()
    .min(1, 'Tin nhắn không được để trống.')
    .max(MAX_CHAT_MESSAGE_LENGTH, `Tin nhắn tối đa ${MAX_CHAT_MESSAGE_LENGTH} ký tự.`)
})

const roomCodePayloadSchema = z.strictObject({
  code: roomCodeSchema
})

const caroMoveSchema = z.strictObject({
  code: roomCodeSchema,
  clientActionId: z.string().uuid().optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
  row: z
    .number({ error: 'Tọa độ hàng phải là số nguyên.' })
    .int('Tọa độ hàng phải là số nguyên.')
    .min(0, 'Tọa độ nước đi nằm ngoài bàn cờ 15x15.')
    .max(CARO_BOARD_SIZE - 1, 'Tọa độ nước đi nằm ngoài bàn cờ 15x15.'),
  col: z
    .number({ error: 'Tọa độ cột phải là số nguyên.' })
    .int('Tọa độ cột phải là số nguyên.')
    .min(0, 'Tọa độ nước đi nằm ngoài bàn cờ 15x15.')
    .max(CARO_BOARD_SIZE - 1, 'Tọa độ nước đi nằm ngoài bàn cờ 15x15.')
})

const unoActionPayloadSchema = z.strictObject({
  code: roomCodeSchema,
  clientActionId: z.string().uuid().optional(),
  matchId: z.string().uuid().optional(),
  action: unoActionSchema
})

const drawStrokeSchema = z.strictObject({
  code: roomCodeSchema,
  points: z
    .array(
      z.strictObject({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1)
      })
    )
    .min(1, 'Nét vẽ cần ít nhất 1 điểm.')
    .max(MAX_STROKE_BATCH_POINTS, 'Lô nét vẽ vượt quá giới hạn cho phép.'),
  color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'Màu nét vẽ không hợp lệ.'),
  size: z.number().min(1).max(30),
  id: z.string().regex(/^[a-z0-9-]{1,40}$/, 'Mã nét vẽ không hợp lệ.').optional(),
  fill: z.boolean().optional()
})

const chooseWordSchema = z.strictObject({
  code: roomCodeSchema,
  word: z.string().min(1).max(60)
})

const guessSubmitSchema = z.strictObject({
  code: roomCodeSchema,
  text: z
    .string({ error: 'Nhập câu đoán của bạn.' })
    .trim()
    .min(1, 'Nhập câu đoán của bạn.')
    .max(120, 'Câu đoán tối đa 120 ký tự.')
})

export type SocketAck<T = unknown> = (
  response: ({ ok: true } & T) | { ok: false; error: string }
) => void

function emitRoomStatePerMember(io: Server, room: ActiveRoom) {
  room.version = (room.version ?? 0) + 1
  for (const player of [...room.players, ...(room.spectators ?? [])]) {
    io.to(player.socketId).emit('room:updated', serializeRoomForSocket(room, player.socketId))
  }
}

function emitPictionaryStatePerMember(io: Server, room: ActiveRoom) {
  if (!room.pictionaryState) return
  for (const player of [...room.players, ...(room.spectators ?? [])]) {
    io.to(player.socketId).emit('pictionary:state', {
      code: room.code,
      state: pictionaryEngine.getPublicState(room.pictionaryState, player.socketId)
    })
  }
}

function notifyPreviousRoom(io: Server, socket: Socket, outcome: RoomLeaveOutcome | null) {
  if (!outcome) return
  void socket.leave(outcome.code)
  if (outcome.updatedRoom) {
    emitRoomStatePerMember(io, outcome.updatedRoom)
  }
}

function identifyMember(socket: Socket, store: LobbyStore) {
  const member = store.member(socket.id),
    session = socket.data.session
  if (member && socket.data.platform && session?.accountId) {
    member.accountId = session.accountId
    const code = store.getSocketRoomCode(socket.id)
    if (code && store.getRoom(code)?.game === 'MEONO' && session.account.avatarUrl) member.avatarPath = session.account.avatarUrl
    member.registered = !session.account.isGuest
    member.connected = true
  }
}

const legacyClocks = new WeakMap<LobbyStore, () => void>()
export function stopLegacyPictionaryClock(store: LobbyStore) {
  legacyClocks.get(store)?.()
  legacyClocks.delete(store)
}
export function registerLobbyHandlers(rawIo: Server, store: LobbyStore, chat?: ChatRepository, prisma?: PrismaClient) {
  const xu = prisma ? new XuService(prisma) : undefined
  const xuGateError = (error: unknown) => error instanceof Error ? error.message : 'Số dư Xu chưa đủ để vào bàn này.'
  const io = deferredIo(rawIo)
  const lobby = getLobbyPublisher(rawIo, store)
  const rateLimiter = new SocketRateLimiter()

  function broadcastPublicLobby() {
    lobby.markChanged()
  }

  const publishHints = createPictionaryHintPublisher(io, store)
  const clock = setInterval(() => {
    publishHints()
    for (const room of store.allRooms()) {
      if (!store.isPictionaryDrawerIdle(room)) continue
      const result = store.skipIdlePictionaryRoom(room.code)
      if (!result) continue
      io.to(room.code).emit('round:end', {
        code: room.code,
        revealedWord: result.revealedWord,
        finished: result.finished,
        nextDrawerNickname: result.nextDrawerNickname,
        scoreboard: result.scoreboard
      })
      emitRoomStatePerMember(io, result.room)
      emitPictionaryStatePerMember(io, result.room)
    }
    for (const result of store.expirePictionaryRounds()) {
      io.to(result.room.code).emit('round:end', {
        code: result.room.code,
        revealedWord: result.revealedWord,
        finished: result.finished,
        nextDrawerNickname: result.nextDrawerNickname,
        scoreboard: result.scoreboard
      })
      emitPictionaryStatePerMember(io, result.room)
      emitRoomStatePerMember(io, result.room)
    }
  }, 250)
  clock.unref()
  legacyClocks.set(store, () => clearInterval(clock))
  io.httpServer?.once('close', () => clearInterval(clock))

  io.on('connection', (socket) => {
    registerRoomListener(socket, 'lobby:list', (ack?: SocketAck<{ rooms: PublicRoomSummary[] }>) => {
      sendAck(ack, { ok: true, rooms: store.listPublicRooms() })
    })

    // Read committed terms without creating a room event or changing membership.
    socket.on('room:join-terms', (payload: unknown, ack?: SocketAck<{ result: ReturnType<typeof virtualJoinTerms> }>) => {
      if (!rateLimiter.consume(socket.id, 'room:join-terms', 8, 30_000))
        return sendAck(ack, { ok: false, error: 'Bạn kiểm tra phòng quá nhanh, vui lòng chờ 30 giây.' })
      const parsed = roomCodePayloadSchema.safeParse(payload)
      if (!parsed.success) return sendAck(ack, { ok: false, error: 'Mã phòng không hợp lệ.' })
      const room = store.getRoom(parsed.data.code)
      const result = store.getSocketRoomCode(socket.id) === parsed.data.code ? null : virtualJoinTerms(room)
      if (result && room && (room.status !== 'WAITING' || room.players.length >= room.maxPlayers)) {
        const canWatch = room.settings?.allowSpectators && (room.spectators?.length ?? 0) < 20
        return sendAck(ack, { ok: false, error: canWatch ? 'Phòng AI đã đủ người chơi. Bạn có thể chọn vào xem.' : 'Phòng AI đã đủ người chơi.' })
      }
      sendAck(ack, { ok: true, result })
    })

    registerRoomListener(socket, 'room:create', async (payload: unknown, ack?: SocketAck<{ room: PublicActiveRoom }>) => {
      if (!rateLimiter.consume(socket.id, 'room:create', 5, 60_000)) {
        sendAck(ack, { ok: false, error: 'Bạn tạo phòng quá nhanh, vui lòng thử lại sau ít phút.' })
        return
      }
      const parsed = createRoomSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Dữ liệu tạo phòng không hợp lệ.'
        })
        return
      }

      const accountId = socket.data.session?.accountId as string | undefined
      if (xu && accountId && xuStakeApplicable(parsed.data.game, parsed.data.settings?.mode ?? 'CASUAL', parsed.data.settings?.botPractice)) {
        try {
          await xu.requireXuBalance(accountId, parsed.data.settings?.xuStake ?? XU_DEFAULT_STAKE)
        } catch (error) {
          sendAck(ack, { ok: false, error: xuGateError(error) })
          return
        }
      }
      let created: { room: ActiveRoom; leftPrevious: RoomLeaveOutcome | null }
      try {
        if (['CHESS', 'CARO'].includes(parsed.data.game) && parsed.data.settings?.mode === 'RANKED')
          throw new Error('Phòng Cờ vua và Caro chỉ hỗ trợ chơi vui. Hãy dùng tìm trận để đấu xếp hạng.')
        created = store.createRoom({
          socketId: socket.id,
          ...parsed.data
        })
      } catch (error) {
        sendAck(ack, {
          ok: false,
          error: error instanceof Error ? error.message : 'Không thể tạo phòng mới.'
        })
        return
      }
      const { room, leftPrevious } = created
      identifyMember(socket, store)
      notifyPreviousRoom(io, socket, leftPrevious)
      void socket.join(room.code)
      broadcastPublicLobby()
      sendAck(ack, { ok: true, room: serializeRoomForSocket(room, socket.id) })
    })

    registerRoomListener(socket, 'room:join', async (payload: unknown, ack?: SocketAck<{ room: PublicActiveRoom }>) => {
      if (!rateLimiter.consume(socket.id, 'room:join', 8, 30_000)) {
        sendAck(ack, { ok: false, error: 'Bạn thử vào phòng quá nhanh, vui lòng chờ 30 giây.' })
        return
      }
      const parsed = joinRoomSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Dữ liệu tham gia phòng không hợp lệ.'
        })
        return
      }

      const joinAccountId = socket.data.session?.accountId as string | undefined
      const alreadyJoined = store.getSocketRoomCode(socket.id) === parsed.data.code
      if (!alreadyJoined && !parsed.data.spectator) {
        const target = store.getRoom(parsed.data.code)
        const error = virtualJoinError(target, parsed.data.confirmedTerms)
        if (error) return sendAck(ack, { ok: false, code: 'AI_CONFIRMATION_REQUIRED', error })
        if (xu && joinAccountId && target
          && !(target.game === 'UNO' && target.players.length >= 2)
          && xuStakeApplicable(target.game, target.settings?.mode, target.settings?.botPractice)) {
          try {
            await xu.requireXuBalance(joinAccountId, target.settings?.xuStake ?? XU_DEFAULT_STAKE)
          } catch (error) {
            sendAck(ack, { ok: false, error: xuGateError(error) })
            return
          }
        }
        const changed = virtualJoinError(store.getRoom(parsed.data.code), parsed.data.confirmedTerms)
        if (changed) return sendAck(ack, { ok: false, code: 'AI_CONFIRMATION_REQUIRED', error: changed })
      }
      const result = store.joinRoom({
        socketId: socket.id,
        ...parsed.data,
        accountId: joinAccountId
      })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }

      identifyMember(socket, store)
      if (prisma && !alreadyJoined && !parsed.data.spectator) {
        try {
          await fundRoom(prisma, result.room)
        } catch (error) {
          store.leaveRoom(socket.id)
          sendAck(ack, { ok: false, error: xuGateError(error) })
          return
        }
      }
      notifyPreviousRoom(io, socket, result.leftPrevious)
      void socket.join(result.room.code)
      emitRoomStatePerMember(io, result.room)
      broadcastPublicLobby()
      sendAck(ack, { ok: true, room: serializeRoomForSocket(result.room, socket.id) })
    })

    registerRoomListener(socket, 'room:leave', (...args: unknown[]) => {
      const ack = args.reverse().find((value) => typeof value === 'function') as
        | SocketAck
        | undefined
      const outcome = store.leaveRoom(socket.id)
      notifyPreviousRoom(io, socket, outcome)
      if (outcome) broadcastPublicLobby()
      sendAck(ack, { ok: true })
    })

    registerRoomListener(socket,
      'game:start',
      async (
        payload: unknown,
        ack?: SocketAck<{
          caroState?: CaroGameState
          pictionaryState?: PictionaryPublicState
          chessState?: ChessState
          xiangqiState?: XiangqiState
          unoState?: UnoPublicState
        }>
      ) => {
        const parsed = roomCodePayloadSchema.safeParse(payload)
        if (!parsed.success) {
          sendAck(ack, {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Yêu cầu bắt đầu ván không hợp lệ.'
          })
          return
        }

        const targetRoom = store.getRoom(parsed.data.code)
        if (prisma && targetRoom && targetRoom.hostSocketId === socket.id && !targetRoom.xuLocked
          && (!targetRoom.matchId || outcome(targetRoom))
          && xuStakeApplicable(targetRoom.game, targetRoom.settings?.mode, targetRoom.settings?.botPractice)) {
          try {
            if (targetRoom.matchId) await persistMatch(prisma, targetRoom)
            await fundRoom(prisma, targetRoom)
          } catch (error) {
            sendAck(ack, { ok: false, error: xuGateError(error) })
            return
          }
        }
        const result = store.startGame({
          socketId: socket.id,
          code: parsed.data.code
        })
        if (!result.ok) {
          sendAck(ack, result)
          return
        }

        emitRoomStatePerMember(io, result.room)
        broadcastPublicLobby()

        if (result.game === 'CHESS') {
          sendAck(ack, { ok: true, chessState: result.chessState })
          return
        }
        if (result.game === 'XIANGQI') {
          sendAck(ack, { ok: true, xiangqiState: serializeRoomForSocket(result.room, socket.id).xiangqiState! })
          return
        }
        if (result.game === 'CARO') {
          sendAck(ack, { ok: true, caroState: result.caroState })
          return
        }
        if (result.game === 'MEONO') {
          sendAck(ack, { ok: true })
          return
        }
        if (result.game === 'UNO') {
          sendAck(ack, { ok: true, unoState: serializeRoomForSocket(result.room, socket.id).unoState! })
          return
        }

        emitPictionaryStatePerMember(io, result.room)
        sendAck(ack, {
          ok: true,
          pictionaryState: pictionaryEngine.getPublicState(result.pictionaryState, socket.id)
        })
      }
    )

    registerRoomListener(socket, 'caro:move', (payload: unknown, ack?: SocketAck<{ caroState: CaroGameState }>) => {
      const parsed = caroMoveSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Nước đi không hợp lệ.'
        })
        return
      }

      const result = realtimeMetrics.measureSync('game_rules', { event: 'caro:move', game: 'CARO' }, () => store.applyCaroMove({
        socketId: socket.id,
        code: parsed.data.code,
        row: parsed.data.row,
        col: parsed.data.col
      }))
      if (!result.ok) {
        const room = store.getRoom(parsed.data.code)
        if (room && store.getSocketRoomCode(socket.id) === room.code)
          emitRoomStatePerMember(io, room)
        sendAck(ack, result)
        return
      }

      emitRoomStatePerMember(io, result.room)
      io.to(parsed.data.code).emit('game:state', {
        code: parsed.data.code,
        caroState: result.caroState
      })
      sendAck(ack, { ok: true, caroState: result.caroState })
    })

    registerRoomListener(socket, 'uno:action', (payload: unknown, ack?: SocketAck<{ unoState: UnoPublicState }>) => {
      const parsed = unoActionPayloadSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Hành động không hợp lệ.'
        })
        return
      }
      if (parsed.data.matchId && store.getRoom(parsed.data.code)?.matchId !== parsed.data.matchId) {
        sendAck(ack, { ok: false, error: 'Ván MỘT! đã thay đổi. Hãy đồng bộ lại bàn chơi.' })
        return
      }
      const result = realtimeMetrics.measureSync('game_rules', { event: 'uno:action', game: 'UNO' }, () => store.applyUnoAction({
        socketId: socket.id,
        code: parsed.data.code,
        action: parsed.data.action
      }))
      if (!result.ok) {
        const room = store.getRoom(parsed.data.code)
        if (room && store.getSocketRoomCode(socket.id) === room.code)
          emitRoomStatePerMember(io, room)
        sendAck(ack, result)
        return
      }
      emitRoomStatePerMember(io, result.room)
      sendAck(ack, { ok: true, unoState: serializeRoomForSocket(result.room, socket.id).unoState! })
    })

    registerRoomListener(socket, 'draw:stroke', (payload: unknown, ack?: SocketAck<{ stroke: DrawStroke }>) => {
      if (!rateLimiter.consume(socket.id, 'draw:stroke', 60, 2_000)) {
        sendAck(ack, { ok: false, error: 'Tốc độ gửi nét vẽ vượt giới hạn cho phép.' })
        return
      }
      const parsed = drawStrokeSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Nét vẽ không hợp lệ.'
        })
        return
      }

      const { code, points, color, size, id, fill } = parsed.data
      const result = store.applyPictionaryStroke({
        socketId: socket.id,
        code,
        stroke: { points, color, size, id, fill }
      })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }

      io.to(code).emit('draw:stroke', { code, stroke: result.stroke })
      sendAck(ack, { ok: true, stroke: result.stroke })
    })

    registerRoomListener(socket, 'draw:clear', (payload: unknown, ack?: SocketAck) => {
      const parsed = roomCodePayloadSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Yêu cầu xóa bảng không hợp lệ.'
        })
        return
      }

      const result = store.clearPictionaryCanvas({ socketId: socket.id, code: parsed.data.code })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }

      io.to(parsed.data.code).emit('draw:clear', { code: parsed.data.code })
      emitPictionaryStatePerMember(io, result.room)
      sendAck(ack, { ok: true })
    })

    registerRoomListener(socket, 'draw:undo', (payload: unknown, ack?: SocketAck) => {
      const parsed = roomCodePayloadSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Yêu cầu hoàn tác không hợp lệ.'
        })
        return
      }

      const result = store.undoPictionaryStroke({ socketId: socket.id, code: parsed.data.code })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }

      emitPictionaryStatePerMember(io, result.room)
      sendAck(ack, { ok: true })
    })

    registerRoomListener(socket, 'pictionary:choose', (payload: unknown, ack?: SocketAck) => {
      const parsed = chooseWordSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, { ok: false, error: parsed.error.issues[0]?.message ?? 'Từ đã chọn không hợp lệ.' })
        return
      }
      const result = store.choosePictionaryWord({ socketId: socket.id, code: parsed.data.code, word: parsed.data.word })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }
      // Guessers need the new word shape too.
      emitPictionaryStatePerMember(io, result.room)
      sendAck(ack, { ok: true })
    })

    registerRoomListener(socket, 'pictionary:gallery', (payload: unknown, ack?: SocketAck<{ drawings: PictionaryDrawing[] }>) => {
      const parsed = roomCodePayloadSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, { ok: false, error: parsed.error.issues[0]?.message ?? 'Yêu cầu không hợp lệ.' })
        return
      }
      sendAck(ack, store.pictionaryDrawings({ socketId: socket.id, code: parsed.data.code }))
    })

    registerRoomListener(socket,
      'guess:submit',
      (payload: unknown, ack?: SocketAck<{ correct: boolean; pointsEarned: number }>) => {
        if (!rateLimiter.consume(socket.id, 'guess:submit', 5, 5_000)) {
          sendAck(ack, {
            ok: false,
            error: 'Bạn đoán quá nhanh, vui lòng chờ vài giây (đạt giới hạn tốc độ).'
          })
          return
        }
        const parsed = guessSubmitSchema.safeParse(payload)
        if (!parsed.success) {
          sendAck(ack, {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Câu đoán không hợp lệ.'
          })
          return
        }

        const result = store.submitPictionaryGuess({
          socketId: socket.id,
          code: parsed.data.code,
          text: parsed.data.text
        })
        if (!result.ok) {
          sendAck(ack, result)
          return
        }

        // A guess that spells out the answer goes back to its sender only (still through the room runtime).
        io.to(result.hidden || result.close ? socket.id : parsed.data.code).emit('chat:message', result.chatMessage)
        if (result.roundEnd) io.to(parsed.data.code).emit('round:end', { code: parsed.data.code, ...result.roundEnd })
        if (result.correct) {
          emitPictionaryStatePerMember(io, result.room)
          emitRoomStatePerMember(io, result.room)
        }
        sendAck(ack, { ok: true, correct: result.correct, pointsEarned: result.pointsEarned, ...(result.close ? { close: true } : {}) })
      }
    )

    registerRoomListener(socket,
      'round:end',
      (
        payload: unknown,
        ack?: SocketAck<{
          revealedWord: string
          finished: boolean
          nextDrawerNickname: string | null
          scoreboard: ScoreEntry[]
        }>
      ) => {
        const parsed = roomCodePayloadSchema.safeParse(payload)
        if (!parsed.success) {
          sendAck(ack, {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Yêu cầu kết thúc vòng không hợp lệ.'
          })
          return
        }

        if (store.getRoom(parsed.data.code)?.settings?.mode === 'RANKED') {
          sendAck(ack, { ok: false, error: 'Vòng Ranked tự kết thúc theo đồng hồ.' })
          return
        }
        const result = store.endPictionaryRound({ socketId: socket.id, code: parsed.data.code })
        if (!result.ok) {
          sendAck(ack, result)
          return
        }

        const summary = {
          code: parsed.data.code,
          revealedWord: result.revealedWord,
          finished: result.finished,
          nextDrawerNickname: result.nextDrawerNickname,
          scoreboard: result.scoreboard
        }
        io.to(parsed.data.code).emit('round:end', summary)
        emitPictionaryStatePerMember(io, result.room)
        emitRoomStatePerMember(io, result.room)
        sendAck(ack, {
          ok: true,
          revealedWord: result.revealedWord,
          finished: result.finished,
          nextDrawerNickname: result.nextDrawerNickname,
          scoreboard: result.scoreboard
        })
      }
    )

    registerRoomListener(socket,
      'chat:history',
      async (payload: unknown, ack?: SocketAck<{ messages: ChatMessage[] }>) => {
        const parsed = z
          .strictObject({ code: roomCodeSchema, before: z.string().uuid().optional() })
          .safeParse(payload)
        if (!parsed.success || store.getSocketRoomCode(socket.id) !== parsed.data.code) {
          sendAck(ack, { ok: false, error: 'Bạn không thuộc phòng này.' })
          return
        }
        if (!rateLimiter.consume(socket.id, 'chat:history', 10, 10_000)) {
          sendAck(ack, { ok: false, error: 'Vui lòng chờ trước khi tải lịch sử tiếp.' })
          return
        }
        const room = store.getRoom(parsed.data.code)
        if (!room) {
          sendAck(ack, { ok: false, error: 'Phòng đã đóng.' })
          return
        }
        try {
          sendAck(ack, {
            ok: true,
            messages: chat
              ? await chat.history(
                  room,
                  parsed.data.before,
                  store.member(socket.id)?.accountId ?? socket.id
                )
              : room.messages.slice(-50)
          })
        } catch {
          sendAck(ack, { ok: false, error: 'Không tải được lịch sử chat.' })
        }
      }
    )

    registerRoomListener(socket, 'chat:send', async (payload: unknown, ack?: SocketAck<{ message: ChatMessage }>) => {
      if (!rateLimiter.consume(socket.id, 'chat:send', 10, 10_000)) {
        sendAck(ack, { ok: false, error: 'Bạn gửi tin nhắn quá nhanh, vui lòng chờ vài giây.' })
        return
      }
      const parsed = sendChatSchema.safeParse(payload)
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Tin nhắn không hợp lệ.'
        })
        return
      }

      const result = store.prepareChatMessage({
        socketId: socket.id,
        code: parsed.data.code,
        text: parsed.data.text
      })
      if (!result.ok) {
        sendAck(ack, result)
        return
      }

      try {
        const message = chat
          ? await chat.save(
              result.room,
              result.message,
              parsed.data.clientMessageId ?? result.message.id
            )
          : result.message
        if (store.getSocketRoomCode(socket.id) !== parsed.data.code) {
          sendAck(ack, { ok: false, error: 'Bạn đã rời phòng.' })
          return
        }
        store.commitChatMessage(result.room, message)
        io.to(parsed.data.code).emit('chat:message', message)
        sendAck(ack, { ok: true, message })
      } catch {
        sendAck(ack, { ok: false, error: 'Không lưu được tin nhắn. Vui lòng thử lại.' })
      }
    })

    registerRoomListener(socket, 'disconnect', () => {
      rateLimiter.clearSocket(socket.id)
      if (socket.data.platform) return
      const outcome = store.leaveRoom(socket.id)
      if (!outcome) return
      if (outcome.updatedRoom) {
        emitRoomStatePerMember(io, outcome.updatedRoom)
      }
      broadcastPublicLobby()
    })
  })
}
