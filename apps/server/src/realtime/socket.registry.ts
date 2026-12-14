import { type PrismaClient } from '@prisma/client'
import { registerMeoGateway } from './gateways/meono.gateway.js'
import { randomUUID } from 'node:crypto'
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
import { deferredIo, deferRoomMembership, persistRoomProjection, registerRoomListener, unoDepartureProjection } from './room-runtime.js'
import { getLobbyPublisher } from './lobby-publisher.js'
import { sendAck } from './events/ack.js'
import { registerChatGateway } from './gateways/chat.gateway.js'
import { registerGamesGateway } from './gateways/games.gateway.js'
import { registerMatchmakingGateway } from './gateways/matchmaking.gateway.js'
import { registerRoomsGateway } from './gateways/rooms.gateway.js'
import { installPacketMiddleware } from './handlers/packet.middleware.js'
import { stopLegacyPictionaryClock } from './handlers/lobby.handler.js'
import { installSocketAuthentication } from './socket.middleware.js'
import { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import { CaroBotService } from '../infrastructure/bots/caro-bots.service.js'
import { botResourceBudget } from '../infrastructure/bots/bot-budget.js'
import { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import { XiangqiMatchmaking } from '../modules/rooms/services/xiangqi-matchmaking.service.js'
import { VirtualRoomsService } from '../modules/rooms/services/virtual-rooms.service.js'
import { virtualConfigKeys } from '../modules/rooms/services/virtual-config.js'
import type { QueueEntry } from './events/gateway-context.js'
import { adminBus, type AdminCommand } from '../infrastructure/messaging/admin.bus.js'
import { outcome } from '../modules/games/services/match-result.service.js'
import { publishRoomRegistry } from '../modules/admin/services/admin-rooms.js'
import { applyNoticeConfig, publicNotices } from '../modules/admin/services/platform-notices.js'
import { realtimeMetrics } from '../infrastructure/observability/realtime.metrics.js'

type Ack = (result: { ok: boolean; error?: string; [key: string]: unknown }) => void

export async function installPlatform(
  rawIo: Server,
  store: LobbyStore,
  prisma: PrismaClient,
  redis: RedisConnection | null,
  snapshotKey = 'main'
) {
  const io = deferredIo(rawIo)
  const accounts = new Accounts(prisma),
    chat = new ChatRepository(prisma)
  const invites = new RoomInvites(prisma, store)
  const disconnected = new Map<string, number>()
  let stopped = false
  let enabledGames = ['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']
  const queued = new Map<string, QueueEntry>()
  const stockfish = new StockfishService(undefined, { budget: botResourceBudget })
  const xiangqiBots = new XiangqiBots(undefined, { budget: botResourceBudget })
  const caroBots = new CaroBotService({ budget: botResourceBudget })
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
  const snapshots = await createSnapshotAdapter({
    io,
    store,
    prisma,
    chat,
    snapshotKey,
    disconnected,
    recorded
  })
  const { capture, publish, runtime } = snapshots
  // Lifecycle events have no client retry. Reconcile an uncertain receipt with the
  // same action identity before admitting a later mutation for the affected room.
  const runLifecycle: typeof runtime.run = async (input, work) => {
    const action = { ...input, actionId: input.actionId ?? randomUUID() }
    for (let attempt = 0; ; attempt++) {
      try { return await runtime.run(action, work) }
      catch (error) {
        if (!(error instanceof PublicError) || error.code !== 'COMMIT_UNCERTAIN' || attempt >= 2) throw error
      }
    }
  }
  const hideChat = (input: { id: string; roomId: string }) => {
    for (const room of store.allRooms()) if (room.id === input.roomId) {
      void runLifecycle({ codes: [room.code], actorId: 'moderation:' + input.roomId, event: 'chat:hidden', payload: input }, () => {
        const current = store.getRoom(room.code)
        if (!current || current.id !== input.roomId) return
        current.messages = current.messages.filter(message => message.id !== input.id)
      }).then(() => io.to(room.code).emit('chat:hidden', { id: input.id }))
        .catch(() => console.error('Chat moderation could not commit; durable recovery retained.'))
    }
  }
  stopLegacyPictionaryClock(store)
  const chessMatchmaking = new ChessMatchmaking({ io, prisma, store, queued, stockfish, publish, capture, runtime })
  const xiangqiMatchmaking = new XiangqiMatchmaking({ io, prisma, store, queued, xiangqiBots, publish, capture, runtime })
  const virtualRooms = new VirtualRoomsService({ io, store, publish, prisma, runtime,
    lobbyChanged: () => getLobbyPublisher(rawIo, store).markChanged() }, { startTimer: false })
  virtualRooms.apply(await prisma.platformConfig.findMany({ where: { key: { in: virtualConfigKeys } } }))
  virtualRooms.start()
  accountEvents.on('chat-hidden', hideChat)
  // Admin commands arrive from any API process (Redis pub/sub) or locally; only the room owner acts on rooms.
  const applyAdminCommand = async (command: AdminCommand) => {
    if (command.type === 'revoke') return revoke({ accountId: command.accountId })
    if (command.type === 'notices:refresh') {
      applyNoticeConfig(await prisma.platformConfig.findMany({ where: { key: { in: ['announcements', 'maintenance'] } } }))
      io.emit('platform:notices', publicNotices())
      return
    }
    const result = await runLifecycle({ codes: [command.code], actorId: 'admin:' + command.code, event: command.type, payload: command }, () => {
      const room = store.getRoom(command.code)
      if (!room) return null
      const members = [...room.players, ...(room.spectators ?? [])].filter(member => !member.isBot)
      const targets = command.type === 'room:kick' ? members.filter(member => member.accountId === command.accountId) : members
      if (!targets.length) return null
      const abort = room.matchId && !outcome(room) &&
        (command.type === 'room:close' || targets.some(target => room.players.includes(target) && !store.pictionaryContinuesWithout(room, target.socketId)))
      const response = { evicted: targets.map(target => target.socketId) }
      const projection = abort ? { __runtimeResult: 'room-command-v1', response, projection: {
        room: structuredClone(room), abort: true, abortReason: command.type === 'room:kick' ? 'ADMIN_KICK' : 'ADMIN_CLOSED'
      } } : null
      if (command.type === 'room:kick') {
        room.kickedAccountIds = [...(room.kickedAccountIds ?? []).filter(id => id !== command.accountId), command.accountId].slice(-100)
      }
      for (const target of targets) {
        store.leaveRoom(target.socketId, 'ADMIN_KICK')
      }
      const remaining = store.getRoom(command.code)
      if (remaining && command.type === 'room:kick') {
        store.systemMessage(remaining, `Quản trị viên đã mời ${targets[0].nickname} ra khỏi phòng.`)
        publish(remaining)
      }
      getLobbyPublisher(rawIo, store).markChanged()
      if (abort && command.type === 'room:kick' && (room.unoState || room.meoState)) {
        const terminal = unoDepartureProjection(room, remaining)
        return terminal ? { __runtimeResult: 'room-command-v1', response, projection: terminal } : response
      }
      return projection ?? response
    })
    await persistRoomProjection(prisma, result, runtime)
    getLobbyPublisher(rawIo, store).markChanged()
    // Delivery is repeatable even when runLifecycle reconciled a lost commit receipt.
    const deliveries = result && 'response' in result ? result.response : result
    for (const socketId of deliveries?.evicted ?? []) {
      io.to(socketId).emit('room:kicked', { reason: command.reason, byAdmin: true, ...(command.type === 'room:close' ? { closed: true } : {}) })
      await io.sockets.sockets.get(socketId)?.leave(command.code)
    }
  }
  const offAdminBus = adminBus.on(applyAdminCommand)
  const roomRegistry = redis
    ? setInterval(() => void publishRoomRegistry(store).catch(() => undefined), 10_000)
    : null
  roomRegistry?.unref()
  if (redis) void publishRoomRegistry(store).catch(() => undefined)
  installSocketAuthentication(io, accounts)
  io.on('connection', (socket) => {
    socket.data.roomRuntime = runtime
    const session = socket.data.session
    deferRoomMembership(socket)
    const restoreMember = () => {
      const members = store.allRooms().flatMap(room => [...room.players, ...(room.spectators ?? [])])
      return members.find(player => player.accountId === session.accountId) ??
        members.find(player => player.socketId === session.lastSocketId && (!player.accountId || player.accountId === session.accountId))
    }
    const ready = runLifecycle({ codes: [], resolveCodes: () => {
      const member = restoreMember()
      const code = member ? store.getSocketRoomCode(member.socketId) : undefined
      return code ? [code] : []
    }, actorId: session.accountId, event: 'session:reconnect', payload: { socketId: socket.id } }, async () => {
      if (!socket.connected || stopped) return
      const member = restoreMember()
      const restoreId = member?.socketId
      if (member && !member.accountId) member.accountId = session.accountId
      if (restoreId && restoreId !== socket.id) {
        const room = store.reconnect(restoreId, socket.id)
        if (room) publish(room)
      }
      return { restoreId }
    }).then(async result => {
      if (!socket.connected || stopped) return
      const code = store.getSocketRoomCode(socket.id)
      if (code) await socket.join(code)
      if (result?.restoreId && result.restoreId !== socket.id) {
        disconnected.delete(result.restoreId)
        io.sockets.sockets.get(result.restoreId)?.disconnect(true)
      }
      await runLifecycle({ codes: [], actorId: session.accountId, event: 'session:activate', payload: { socketId: socket.id } }, async () => {
        // A newer connection may have won the actor queue while this socket was
        // delivering its restore result. Never overwrite that socket's session.
        const current = restoreMember()
        if (!socket.connected || (current && current.socketId !== socket.id)) throw new Error('Phiên đã được kết nối ở nơi khác.')
        await prisma.session.update({ where: { id: session.id }, data: { lastSocketId: socket.id } })
        markOnline(session.accountId, socket.id)
      })
      socket.emit('session:ready', { account: publicAccount(session.account), restoredRoomCode: store.getSocketRoomCode(socket.id) ?? null })
      socket.emit('platform:notices', publicNotices())
    }).catch(error => { socket.disconnect(true); throw error })
    // Legacy listeners are registered first. Gate every incoming packet until
    // reconnect commits, so an early state sync or move cannot see its draft.
    socket.use((_packet, next) => { void ready.then(() => next(), () => next(new Error('Không khôi phục được phiên.'))) })
    void ready.catch(() => undefined)
    installPacketMiddleware({
      socket,
      session,
      store,
      prisma,
      invites,
      accounts,
      redis,
      enabledGames: () => enabledGames
    })
    const handle = <T>(
      event: string,
      schema: z.ZodType<T>,
      action: (input: T) => unknown | Promise<unknown>
    ) => {
      registerRoomListener(socket, event, async (payload: unknown, ack?: Ack) => {
        try {
          const input = schema.parse(payload),
            result = await realtimeMetrics.measure('game_rules', { event }, async () => action(input))
          const code = store.getSocketRoomCode(socket.id),
            room = code ? store.getRoom(code) : undefined
          if (room && !['state:sync', 'matchmaking:join', 'matchmaking:cancel'].includes(event)) publish(room)
          // Checkpoint runs separately after durable room event commit.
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
    registerMeoGateway(gatewayContext)
    registerChatGateway(gatewayContext)
    registerGamesGateway(gatewayContext)
    registerMatchmakingGateway(gatewayContext)

    socket.on('disconnect', () => {
      markOffline(session.accountId, socket.id)
      for (const [key, group] of queued) if (group.members.includes(socket.id)) queued.delete(key)
      void runLifecycle({ codes: [], resolveCodes: () => {
        const code = store.getSocketRoomCode(socket.id)
        return code ? [code] : []
      }, actorId: session.accountId, event: 'session:disconnect', payload: { socketId: socket.id } }, () => {
        const member = store.member(socket.id)
        const code = store.getSocketRoomCode(socket.id), room = code ? store.getRoom(code) : undefined
        if (!member || !room) return
        member.connected = false
        if (room.unoState && room.players.includes(member)) store.tickUnoRoom(room)
        store.systemMessage(room, member.nickname + ' mất kết nối, giữ chỗ 60 giây.')
        publish(room)
      }).then(() => {
        if (store.member(socket.id)?.connected === false) disconnected.set(socket.id, Date.now() + 60_000)
      }).catch(() => { if (!stopped) console.error('Disconnect could not commit; durable recovery retained.') })
    })
  })

  const stopTick = startPlatformTick({
    closeBots: async () => { await Promise.all([caroBots.close(), stockfish.close(), xiangqiBots.close()]) },
    runtime,
    caroBots,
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
    applyVirtualConfig: rows => virtualRooms.apply(rows),
    setEnabledGames: (games) => {
      enabledGames = games
    }
  })
  return {
    capture,
    stop: async () => {
      stopped = true
      await Promise.all([virtualRooms.stop(), stopTick()])
      chessMatchmaking.stop()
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
