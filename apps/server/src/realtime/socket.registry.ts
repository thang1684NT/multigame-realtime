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
import { adminBus, type AdminCommand } from '../infrastructure/messaging/admin.bus.js'
import { outcome, persistMatch } from '../modules/games/services/match-result.service.js'
import { publishRoomRegistry } from '../modules/admin/services/admin-rooms.js'
import { applyNoticeConfig, publicNotices } from '../modules/admin/services/platform-notices.js'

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
  // Admin commands arrive from any API process (Redis pub/sub) or locally; only the room owner acts on rooms.
  const applyAdminCommand = async (command: AdminCommand) => {
    if (command.type === 'revoke') return revoke({ accountId: command.accountId })
    if (command.type === 'notices:refresh') {
      applyNoticeConfig(await prisma.platformConfig.findMany({ where: { key: { in: ['announcements', 'maintenance'] } } }))
      io.emit('platform:notices', publicNotices())
      return
    }
    const room = store.getRoom(command.code)
    if (!room) return
    const abortMatch = async (reason: string) => {
      if (!room.matchId || outcome(room)) return
      await persistMatch(prisma, room)
      await prisma.matchRecord.updateMany({
        where: { id: room.matchId, status: 'IN_GAME' },
        data: { status: 'ABORTED', endedAt: new Date(), result: { reason, winners: [], draw: true } }
      })
    }
    const evict = (socketId: string, payload: Record<string, unknown>) => {
      store.leaveRoom(socketId)
      io.to(socketId).emit('room:kicked', payload)
      void io.sockets.sockets.get(socketId)?.leave(room.code)
    }
    const members = [...room.players, ...(room.spectators ?? [])].filter((m) => !m.isBot)
    if (command.type === 'room:kick') {
      const targets = members.filter((m) => m.accountId === command.accountId)
      if (!targets.length) return
      // Remember the kick so the account cannot rejoin this room with the same code (bounded).
      room.kickedAccountIds = [...(room.kickedAccountIds ?? []).filter((id) => id !== command.accountId), command.accountId].slice(-100)
      if (targets.some((t) => room.players.includes(t))) await abortMatch('ADMIN_KICK')
      for (const t of targets) evict(t.socketId, { reason: command.reason, byAdmin: true })
      const remaining = store.getRoom(command.code)
      if (remaining) {
        store.systemMessage(remaining, `Quản trị viên đã mời ${targets[0].nickname} ra khỏi phòng.`)
        publish(remaining)
      }
    } else {
      await abortMatch('ADMIN_CLOSED')
      for (const m of members) evict(m.socketId, { reason: command.reason, closed: true })
    }
    // Lobbies must stop listing a room that an admin action removed.
    if (!store.getRoom(command.code)) io.emit('lobby:rooms', store.listPublicRooms())
    await capture()
  }
  const offAdminBus = adminBus.on(applyAdminCommand)
  const roomRegistry = redis
    ? setInterval(() => void publishRoomRegistry(store).catch(() => undefined), 10_000)
    : null
  roomRegistry?.unref()
  if (redis) void publishRoomRegistry(store).catch(() => undefined)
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
    socket.emit('platform:notices', publicNotices())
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
      offAdminBus()
      if (roomRegistry) clearInterval(roomRegistry)
      stopped = true
      await snapshots.stop()
    }
  }
}
