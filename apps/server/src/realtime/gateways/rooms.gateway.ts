import { z } from 'zod'
import { outcome, persistMatch } from '../../modules/games/services/match-result.service.js'
import { clearRoomStake, waitingStakeId, xuStakeApplicable, type RoomSettings } from '../../modules/rooms/services/room.service.js'
import { fundRoom, fundRoomSide } from '../../modules/rooms/services/room-escrow.service.js'
import { XU_MAX_STAKE, XU_MIN_STAKE } from '../../modules/xu/xu.constants.js'
import { tryStartPendingRanked } from '../../modules/rooms/services/ranked-ready.js'
import type { GatewayContext } from '../events/gateway-context.js'
import { codeSchema, settingsSchema, virtualJoinTermsSchema } from '../events/room.schemas.js'
import { afterRoomCommit, persistRoomProjection } from '../room-runtime.js'
export function registerRoomsGateway(context: GatewayContext) {
  const { io, store, prisma, socket, invites, publish, handle, roomFor, enabledGames } = context
  handle(
    'room:security',
    z
      .strictObject({
        ...codeSchema.shape,
        locked: z.boolean().optional(),
        password: z.string().min(1).max(64).nullable().optional()
      })
      .refine((input) => input.locked !== undefined || input.password !== undefined),
    (input) => store.setSecurity(socket.id, input.code, input)
  )
  const settlePreviousGame = async (room: ReturnType<typeof roomFor>) => {
    if (room.xuStakeId && !waitingStakeId(room) && outcome(room)) await persistMatch(prisma, room)
  }
  const xuActiveGame = (room: ReturnType<typeof roomFor>) =>
    (room.caroState && !room.caroState.winner) ||
    (room.chessState && !room.chessState.winner) ||
    (room.xiangqiState && !room.xiangqiState.winner) ||
    room.unoState?.status === 'PLAYING' ||
    room.pictionaryState?.status === 'DRAWING'
  handle(
    'room:xu-configure',
    z.strictObject({
      ...codeSchema.shape,
      stake: z.number().int().min(XU_MIN_STAKE).max(XU_MAX_STAKE)
    }),
    async (input) => {
      const room = roomFor(input.code, true)
      if (!xuStakeApplicable(room.game, room.settings?.mode, room.settings?.botPractice))
        throw new Error('Phòng này không đặt Xu.')
      if (xuActiveGame(room)) throw new Error('Không đổi mức Xu giữa ván.')
      if (room.game === 'UNO' && room.players.length > 2) throw new Error('Bàn MỘT! từ 3 người không đặt Xu.')
      await settlePreviousGame(room)
      room.settings!.xuStake = input.stake
      clearRoomStake(room)
      await fundRoom(prisma, room)
      return room
    }
  )
  handle(
    'room:xu-accept',
    z.strictObject({ ...codeSchema.shape, requestId: z.string().uuid() }),
    async (input) => {
      const room = roomFor(input.code)
      if (!xuStakeApplicable(room.game, room.settings?.mode, room.settings?.botPractice))
        throw new Error('Phòng này không đặt Xu.')
      if (xuActiveGame(room)) throw new Error('Ván đang diễn ra, không đặt thêm Xu.')
      const humans = room.players.filter(player => !player.isBot)
      if (humans.some(player => !player.accountId))
        throw new Error('Đặt Xu cần người chơi thật trong phòng.')
      const actorId = socket.data.session.accountId as string
      if (!humans.some(player => player.accountId === actorId))
        throw new Error('Bạn không phải người chơi trong ván này.')
      if (room.players.length !== 2) throw new Error('Đặt Xu cần đủ 2 người chơi trong phòng.')
      await settlePreviousGame(room)
      await fundRoomSide(prisma, room, actorId)
      return room
    }
  )
  handle(
    'room:xu-cancel',
    z.strictObject({ ...codeSchema.shape }),
    async (input) => {
      const room = roomFor(input.code)
      if (xuActiveGame(room)) throw new Error('Không hủy Xu giữa ván.')
      if (!room.players.some(player => player.socketId === socket.id)) throw new Error('Bạn không phải người chơi trong ván này.')
      if (waitingStakeId(room)) clearRoomStake(room)
      return room
    }
  )
  handle(
    'room:invite:respond',
    z.strictObject({
      inviteId: z.string().uuid(),
      action: z.enum(['ACCEPT', 'DECLINE']),
      confirmedTerms: virtualJoinTermsSchema.optional(),
      password: z.string().max(64).optional(),
      spectator: z.boolean().optional()
    }),
    async (input) => {
      const result = await invites.respond(socket.data.session.account, socket.id, input)
      if ('declined' in result) return result
      if (result.leftPrevious) {
        await socket.leave(result.leftPrevious.code)
        if (result.leftPrevious.updatedRoom) publish(result.leftPrevious.updatedRoom)
      }
      await socket.join(result.room.code)
      return result.room
    }
  )
  handle('state:sync', z.strictObject({}), () => {
    const code = store.getSocketRoomCode(socket.id),
      room = code ? store.getRoom(code) : undefined
    return room ?? null
  })
  handle('room:ready', z.strictObject({ ...codeSchema.shape, ready: z.boolean() }), async (input) => {
    const room = roomFor(input.code)
    if (
      (room.caroState && !room.caroState.winner) ||
      (room.chessState && !room.chessState.winner) ||
      (room.xiangqiState && !room.xiangqiState.winner) ||
      room.unoState?.status === 'PLAYING' ||
      (room.meoState && room.meoState.core.phase.t !== 'over') ||
      room.pictionaryState?.status === 'DRAWING' ||
      room.pictionaryState?.status === 'ROUND_END'
    )
      throw new Error('Chờ ván hiện tại kết thúc để sẵn sàng.')
    const member = room.players.find((player) => player.socketId === socket.id)
    if (!member) throw new Error('Không có người chơi.')
    if (room.matchmakingManaged && outcome(room)) throw new Error('Hãy tìm trận xếp hạng mới để ghép đối thủ theo Elo hiện tại.')
    if (room.readyDeadlineAt && Date.now() >= room.readyDeadlineAt) throw new Error('Đã hết thời gian xác nhận trận.')
    member.ready = input.ready
    // Ranked pairing waiting for acceptances: start as soon as everyone pressed ready.
    if (room.matchmakingManaged && room.readyDeadlineAt && !room.matchId) {
      await tryStartPendingRanked({ io, store, prisma, publish }, room)
      return room
    }
    // Both sides ready (including a bot that already pressed ready): start immediately instead of hanging.
    // Practice rooms (UNO botPractice) are exempt: the host must press start explicitly, so
    // pre-readying then adding a bot cannot pull them into the round. Casual/ranked rooms
    // with virtual players keep the ready-means-start behaviour.
    if (room.game !== 'MEONO' && !(room.game === 'UNO' && (room.settings?.botPractice || room.settings?.mode === 'RANKED')) && !room.matchmakingManaged && !outcome(room) && room.players.length === 2 && room.players.every(player => player.ready)) {
      await fundRoom(prisma, room)
      const started = store.startGame({ socketId: room.hostSocketId, code: room.code })
      if (!started.ok) throw new Error(started.error)
      return room
    }
    if (outcome(room) && room.players.length >= 2 && room.players.every(player => player.ready)) {
      const previousMatch = room.matchId
      // Commit the finished match before replacing its state with the rematch.
      await persistMatch(prisma, structuredClone(room))
      if (room.matchId !== previousMatch || !room.players.every(player => player.ready)) return room
      await fundRoom(prisma, room)
      const result = store.startGame({ socketId: room.hostSocketId, code: room.code })
      if (!result.ok) throw new Error(result.error)
      store.systemMessage(room, 'Tất cả đã sẵn sàng. Ván mới bắt đầu!')
    }
    return room
  })
  handle(
    'room:configure',
    z.strictObject({
      ...codeSchema.shape,
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']),
      settings: settingsSchema
    }),
    async (input) => {
      if (!enabledGames().includes(input.game)) throw new Error('Game đang tạm khóa.')
      const current = roomFor(input.code, true)
      await settlePreviousGame(current)
      const room = store.configureRoom(
        socket.id,
        input.code,
        input.game,
        input.settings as Partial<RoomSettings>
      )
      await fundRoom(prisma, room)
      return room
    }
  )
  handle(
    'room:moderate',
    z.strictObject({
      ...codeSchema.shape,
      target: z.string().min(1).max(100),
      action: z.enum(['KICK', 'MUTE', 'UNMUTE', 'TRANSFER'])
    }),
    async (input) => {
      const room = roomFor(input.code, true),
        target = [...room.players, ...(room.spectators ?? [])].find(
          (player) => player.socketId === input.target
        )
      if (!target || input.target === socket.id) throw new Error('Thành viên không hợp lệ.')
      if (
        room.settings?.mode === 'RANKED' &&
        room.players.includes(target) &&
        room.matchId &&
        !outcome(room) &&
        ['KICK', 'TRANSFER'].includes(input.action)
      )
        throw new Error('Không thay đổi người chơi giữa ván Ranked.')
      if (input.action === 'KICK') {
        if (room.meoState && !outcome(room) && room.players.includes(target)) throw new Error('Không thể mời người chơi ra giữa ván Mèo Nổ.')
        if (room.unoState?.status === 'PLAYING' && room.players.includes(target)) throw new Error('Không thể mời người chơi ra giữa ván MỘT!.')
        if (room.matchId && !outcome(room) && !store.pictionaryContinuesWithout(room, input.target)) {
          const projection = { __runtimeResult: 'room-command-v1', response: null, projection: { room: structuredClone(room), abort: true, abortReason: 'KICKED' } }
          afterRoomCommit(() => persistRoomProjection(prisma, projection))
        }
        store.leaveRoom(input.target)
        io.to(input.target).emit('room:kicked')
        void io.sockets.sockets.get(input.target)?.leave(room.code)
      }
      if (input.action === 'TRANSFER') {
        if (!room.players.includes(target) || target.isBot)
          throw new Error('Không thể chuyển quyền cho người này.')
        room.hostSocketId = target.socketId
      }
      if (['MUTE', 'UNMUTE'].includes(input.action)) target.muted = input.action === 'MUTE'
      store.systemMessage(room, `Chủ phòng: ${input.action} ${target.nickname}.`)
    }
  )
  handle(
    'room:bot',
    z.strictObject({
      ...codeSchema.shape,
      difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
      elo: z.number().int().min(500).max(3000).optional()
    }).refine(input => input.elo !== undefined || input.difficulty !== undefined),
    async (input) => {
      const room = roomFor(input.code, true)
      if (room.game === 'PICTIONARY' || room.settings?.mode === 'RANKED')
        throw new Error('Bot chỉ hỗ trợ các trò chơi bàn ở chế độ chơi vui.')
      if (room.game === 'XIANGQI') {
        if (!context.xiangqiBots.available(room.settings?.xiangqiVariant ?? 'OPEN')) throw new Error('Bot đang tạm ngưng. Vui lòng thử lại sau.')
        store.addXiangqiBot(room, input.elo ?? { easy: 500, medium: 1500, hard: 2500 }[input.difficulty ?? 'medium'])
      } else if (room.game === 'CHESS') {
        if (!context.stockfish.available) throw new Error('Bot đang tạm ngưng. Vui lòng thử lại sau.')
        const elo = input.elo ?? { easy: 500, medium: 1500, hard: 2500 }[input.difficulty ?? 'medium']
        store.addChessBot(room, elo)
      } else {
        store.addBot(room, input.difficulty ?? 'medium')
      }
      await fundRoom(prisma, room)
    }
  )
  handle(
    'room:invite',
    z.strictObject({ ...codeSchema.shape, targetId: z.string().uuid() }),
    async (input) => {
      roomFor(input.code)
      return invites.create(socket.data.session.account, socket.id, input.code, input.targetId)
    }
  )
}
