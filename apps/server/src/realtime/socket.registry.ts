import { type PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { z } from 'zod'
import type { RedisConnection } from '../config/redis.config.js'
import { markOffline, markOnline } from '../infrastructure/cache/presence.cache.js'
import { startPlatformTick } from '../jobs/platform-tick.job.js'
import { accountEvents, Accounts, publicAccount } from '../modules/auth/services/auth.service.js'
import { ChatRepository } from '../modules/chat/repositories/chat.repository.js'
import { RoomInvites } from '../modules/rooms/services/room-invite.service.js'
import {
  LobbyStore,
  serializeRoomForSocket,
  type ActiveRoom
} from '../modules/rooms/services/room.service.js'
import { PublicError } from '../shared/errors/public.error.js'
import { createSnapshotAdapter } from './adapters/snapshot.adapter.js'
import { sendAck } from './events/ack.js'
import { registerChatGateway } from './gateways/chat.gateway.js'
import { registerGamesGateway } from './gateways/games.gateway.js'
import { registerMatchmakingGateway } from './gateways/matchmaking.gateway.js'
import { registerRoomsGateway } from './gateways/rooms.gateway.js'
import { installPacketMiddleware } from './handlers/packet.middleware.js'
import { installSocketAuthentication } from './socket.middleware.js'
import { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import { XiangqiMatchmaking } from '../modules/rooms/services/xiangqi-matchmaking.service.js'
import type { QueueEntry } from './events/gateway-context.js'

type Ack = (result: { ok: boolean; error?: string; [key: string]: unknown }) => void

export async function installPlatform(
  io: Server,
  store: LobbyStore,
  prisma: PrismaClient,
  redis: RedisConnection | null,
  snapshotKey = 'main'
) {
  const accounts = new Accounts(prisma),
    chat = new ChatRepository(prisma)
  const invites = new RoomInvites(prisma, store)
  const disconnected = new Map<string, number>()
  let stopped = false
  let enabledGames = ['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI']
  const queued = new Map<string, QueueEntry>()
  const stockfish = new StockfishService()
  const xiangqiBots = new XiangqiBots()
  const actionCache = new Map<string, { result: unknown; expires: number }>()
  const recorded = new Set<string>(),
    announced = new Set<string>()
  const revoke = (input: { accountId?: string; tokenHash?: string }) => {
    for (const socket of io.sockets.sockets.values())
      if (
        (input.accountId && socket.data.session?.accountId === input.accountId) ||
        (input.tokenHash && socket.data.session?.tokenHash === input.tokenHash)
      ) {
        socket.emit('session:expired')
        socket.disconnect(true)
      }
  }
  accountEvents.on('revoked', revoke)
  const notify = (event: {
    accountId: string
    id: string
    kind: string
    inviteId?: string
    roomCode?: string
  }) => {
    for (const socket of io.sockets.sockets.values())
      if (socket.data.session?.accountId === event.accountId) socket.emit('notification:new', event)
  }
  accountEvents.on('notification', notify)
  const hideChat = (input: { id: string; roomId: string }) => {
    for (const room of store.allRooms())
      if (room.id === input.roomId) {
        room.messages = room.messages.filter((message) => message.id !== input.id)
        io.to(room.code).emit('chat:hidden', { id: input.id })
      }
    void capture()
  }
  const snapshots = await createSnapshotAdapter({
    io,
    store,
    prisma,
    chat,
    snapshotKey,
    disconnected,
    recorded
  })
  const { capture, publish } = snapshots
  const chessMatchmaking = new ChessMatchmaking({ io, prisma, store, queued, stockfish, publish, capture })
  const xiangqiMatchmaking = new XiangqiMatchmaking({ io, prisma, store, queued, xiangqiBots, publish, capture })
  accountEvents.on('chat-hidden', hideChat)
  installSocketAuthentication(io, accounts)
  io.on('connection', (socket) => {
    const session = socket.data.session
    markOnline(session.accountId, socket.id)
    const previousId = session.lastSocketId as string | null
    const accountMember = store
      .allRooms()
      .flatMap((room) => [...room.players, ...(room.spectators ?? [])])
      .find((player) => player.accountId === session.accountId)
    const restoreId =
      previousId && store.getSocketRoomCode(previousId) ? previousId : accountMember?.socketId
    if (restoreId) {
      disconnected.delete(restoreId)
      const room = store.reconnect(restoreId, socket.id)
      if (room) {
        void socket.join(room.code)
        publish(room)
      }
      if (restoreId !== socket.id) io.sockets.sockets.get(restoreId)?.disconnect(true)
    }
    void prisma.session
      .update({ where: { id: session.id }, data: { lastSocketId: socket.id } })
      .catch(() => socket.disconnect(true))
    socket.emit('session:ready', { account: publicAccount(session.account), restoredRoomCode: store.getSocketRoomCode(socket.id) ?? null })
    installPacketMiddleware({
      socket,
      session,
      store,
      prisma,
      invites,
      accounts,
      redis,
      actionCache,
      enabledGames: () => enabledGames
    })
    socket.onAny((event: string) => {
      if (['room:create', 'room:join', 'room:leave', 'room:invite:respond'].includes(event))
        for (const [key, entry] of queued) if (entry.members.includes(socket.id)) queued.delete(key)
      const priorCode = store.getSocketRoomCode(socket.id)
      const priorMatch = priorCode ? store.getRoom(priorCode)?.matchId : undefined
      queueMicrotask(() => {
        const member = store.member(socket.id)
        if (member) {
          const roomCode = store.getSocketRoomCode(socket.id),
            activeRoom = roomCode ? store.getRoom(roomCode) : undefined
          if (activeRoom) activeRoom.lastActiveAt = Date.now()
          member.accountId = session.accountId
          member.registered = !socket.data.session.account.isGuest
          member.connected = true
          if (
            activeRoom &&
            ['room:create', 'room:join'].includes(event) &&
            priorCode !== activeRoom.code
          ) {
            store.systemMessage(activeRoom, `${member.nickname} đã vào phòng.`)
            publish(activeRoom)
          }
          if (
            activeRoom &&
            event === 'game:start' &&
            activeRoom.matchId &&
            activeRoom.matchId !== priorMatch
          ) {
            store.systemMessage(activeRoom, `Ván ${activeRoom.game} đã bắt đầu.`)
            publish(activeRoom)
          }
        }
        if (!['draw:stroke', 'chat:history', 'lobby:list', 'state:sync'].includes(event))
          void capture()
      })
    })
    const handle = <T>(
      event: string,
      schema: z.ZodType<T>,
      action: (input: T) => unknown | Promise<unknown>
    ) => {
      socket.on(event, async (payload: unknown, ack?: Ack) => {
        try {
          const input = schema.parse(payload),
            result = await action(input)
          const code = store.getSocketRoomCode(socket.id),
            room = code ? store.getRoom(code) : undefined
          if (room) publish(room)
          await capture()
          const visible =
            result && typeof result === 'object' && 'players' in result && 'code' in result
              ? serializeRoomForSocket(result as ActiveRoom, socket.id)
              : result
          sendAck(ack, { ok: true, result: visible })
        } catch (error) {
          // A late move may have advanced the authoritative clock and skipped
          // a turn before being rejected; both players still need that state.
          if (event === 'chess:move' || event === 'xiangqi:move') {
            const code = store.getSocketRoomCode(socket.id)
            const room = code ? store.getRoom(code) : undefined
            if (room) publish(room)
          }
          sendAck(ack, {
            ok: false,
            code: error instanceof PublicError ? error.code : 'REQUEST_REJECTED',
            error:
              error instanceof z.ZodError
                ? 'Dữ liệu không hợp lệ.'
                : error instanceof Error
                  ? error.message
                  : 'Không xử lý được yêu cầu.'
          })
        }
      })
    }
    const roomFor = (code: string, host = false) => {
      const room = store.getRoom(code)
      if (
        !room ||
        store.getSocketRoomCode(socket.id) !== room.code ||
        (host && room.hostSocketId !== socket.id)
      )
        throw new Error('Bạn không có quyền trong phòng này.')
      return room
    }

    const gatewayContext = {
      xiangqiBots,
      xiangqiMatchmaking,
      stockfish,
      chessMatchmaking,
      io,
      store,
      prisma,
      socket,
      session,
      invites,
      publish,
      handle,
      roomFor,
      queued,
      enabledGames: () => enabledGames
    }
    registerRoomsGateway(gatewayContext)
    registerChatGateway(gatewayContext)
    registerGamesGateway(gatewayContext)
    registerMatchmakingGateway(gatewayContext)

    socket.on('disconnect', () => {
      markOffline(session.accountId, socket.id)
      for (const [key, group] of queued) if (group.members.includes(socket.id)) queued.delete(key)
      const member = store.member(socket.id)
      if (member) {
        member.connected = false
        disconnected.set(socket.id, Date.now() + 60_000)
      }
      const code = store.getSocketRoomCode(socket.id),
        room = code ? store.getRoom(code) : undefined
      if (room) {
        store.systemMessage(
          room,
          (member?.nickname ?? 'Người chơi') + ' mất kết nối, giữ chỗ 60 giây.'
        )
        publish(room)
      }
      void capture()
    })
  })

  const stopTick = startPlatformTick({
    xiangqiBots,
    xiangqiMatchmaking,
    stockfish,
    chessMatchmaking,
    io,
    store,
    prisma,
    disconnected,
    recorded,
    announced,
    publish,
    capture,
    isStopped: () => stopped,
    setEnabledGames: (games) => {
      enabledGames = games
    }
  })
  return {
    capture,
    stop: async () => {
      stopTick()
      chessMatchmaking.stop()
      stockfish.close()
      xiangqiBots.close()
      xiangqiMatchmaking.stop()
      accountEvents.off('revoked', revoke)
      accountEvents.off('notification', notify)
      accountEvents.off('chat-hidden', hideChat)
      stopped = true
      await snapshots.stop()
    }
  }
}
