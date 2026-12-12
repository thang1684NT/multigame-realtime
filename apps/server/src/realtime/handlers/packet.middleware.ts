import { z } from 'zod'
import type { RedisConnection } from '../../config/redis.config.js'
import type { Accounts } from '../../modules/auth/services/auth.service.js'
import { outcome, persistMatch } from '../../modules/games/services/match-result.service.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { blockedByMaintenance, maintenanceMessage } from '../../modules/admin/services/platform-notices.js'
import type { GatewayContext } from '../events/gateway-context.js'
export function installPacketMiddleware(
  context: Pick<
    GatewayContext,
    'socket' | 'session' | 'store' | 'prisma' | 'invites' | 'enabledGames'
  > & {
    accounts: Accounts
    redis: RedisConnection | null
    actionCache: Map<string, { result: unknown; expires: number }>
  }
) {
  const { socket, session, store, prisma, invites, accounts, redis, actionCache, enabledGames } =
    context
  let lastVerified = 0
  socket.use(async (packet, next) => {
    try {
      if (Date.now() - lastVerified > 5000) {
        const valid = await accounts.session(socket.data.token)
        if (!valid) {
          next(new Error('Phiên hết hạn.'))
          socket.disconnect(true)
          return
        }
        socket.data.session = valid
        lastVerified = Date.now()
      }
      const event = packet[0] as string
      if (blockedByMaintenance(event, packet[1], socket.data.session?.account?.role)) {
        const ack = packet.at(-1)
        if (typeof ack === 'function') ack({ ok: false, code: 'MAINTENANCE', error: maintenanceMessage() })
        return
      }
      if (event === 'room:create' && packet[1] && !enabledGames().includes(packet[1].game)) {
        const ack = packet.at(-1)
        if (typeof ack === 'function') ack({ ok: false, error: 'Game đang tạm khóa.' })
        return
      }
      if (
        ['caro:move', 'chess:move', 'xiangqi:move'].includes(event) &&
        typeof packet[1]?.clientActionId === 'string' &&
        /^[0-9a-f-]{36}$/i.test(packet[1].clientActionId)
      ) {
        const code = store.getSocketRoomCode(socket.id),
          room = code ? store.getRoom(code) : undefined
        const key = `${session.accountId}:${room?.matchId}:${packet[1].clientActionId}`
        const previous = actionCache.get(key),
          originalAck = packet.at(-1)
        if (previous && previous.expires > Date.now()) {
          if (typeof originalAck === 'function') originalAck(previous.result)
          return
        }
        if (typeof originalAck === 'function')
          packet[packet.length - 1] = (result: unknown) => {
            actionCache.set(key, { result, expires: Date.now() + 120000 })
            if (actionCache.size > 10000) actionCache.delete(actionCache.keys().next().value!)
            originalAck(result)
          }
      }
      const member = store.member(socket.id)
      if (member?.muted && ['chat:send', 'chat:react'].includes(event)) {
        const ack = packet.at(-1)
        if (typeof ack === 'function') ack({ ok: false, error: 'Bạn đang bị tắt chat.' })
        return
      }
      if (redis) {
        const windows: Record<string, [number, number]> = {
          'room:join': [8, 30],
          'room:invite:respond': [8, 30],
          'room:invite': [10, 60],
          'room:security': [10, 60],
          'guess:submit': [5, 5],
          'chat:send': [10, 10],
          'room:create': [5, 60],
          'draw:stroke': [60, 2]
        }
        const [max, seconds] = windows[event] ?? [120, 10]
        const count = await redis.eval(
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
          {
            keys: [`multigame:limit:${session.accountId}:${event}`],
            arguments: [String(seconds)]
          }
        )
        if (Number(count) > max) {
          const ack = packet.at(-1)
          if (typeof ack === 'function')
            ack({ ok: false, error: 'Thao tác quá nhanh, vui lòng chờ.' })
          return
        }
      }
      if (event === 'room:leave') {
        const code = store.getSocketRoomCode(socket.id),
          room = code ? store.getRoom(code) : undefined
        if (
          room?.matchId &&
          !outcome(room) &&
          room.players.some((player) => player.socketId === socket.id)
        ) {
          if (room.caroState) {
            room.caroState.winner = room.caroState.players.X.socketId === socket.id ? 'O' : 'X'
            room.finishReason = 'LEFT_ROOM'
            await persistMatch(prisma, room)
          } else if (room.chessState) {
            room.chessState.winner = room.chessState.players.w.socketId === socket.id ? 'b' : 'w'
            room.chessState.reason = 'LEFT_ROOM'
            await persistMatch(prisma, room)
          } else if (room.xiangqiState) {
            room.xiangqiState.winner = room.xiangqiState.players.r.socketId === socket.id ? 'b' : 'r'
            room.xiangqiState.reason = 'LEFT_ROOM'
            await persistMatch(prisma, room)
          } else {
            await persistMatch(prisma, room)
            await prisma.matchRecord.updateMany({
              where: { id: room.matchId, status: 'IN_GAME' },
              data: {
                status: 'ABORTED',
                endedAt: new Date(),
                result: { reason: 'PLAYER_LEFT', winners: [], draw: true }
              }
            })
          }
        }
      }
      if (
        ['room:create', 'room:join'].includes(event) &&
        packet[1] &&
        typeof packet[1] === 'object'
      ) {
        if (event === 'room:join' && typeof packet[1].code === 'string') {
          const room = store.getRoom(packet[1].code)
          if (room) await invites.assertNotBlocked(session.accountId, room)
        }
        const currentCode = store.getSocketRoomCode(socket.id),
          currentRoom = currentCode ? store.getRoom(currentCode) : undefined
        if (
          currentRoom?.matchId &&
          !outcome(currentRoom) &&
          currentRoom.players.some((player) => player.socketId === socket.id)
        ) {
          const ack = packet.at(-1)
          if (typeof ack === 'function')
            ack({ ok: false, error: 'Hãy rời ván hiện tại trước khi chuyển phòng.' })
          return
        }
        if (!socket.data.session.account.isGuest)
          packet[1].nickname = socket.data.session.account.displayName
        else {
          const nickname = z.string().trim().min(2).max(24).safeParse(packet[1].nickname)
          if (nickname.success) {
            await prisma.account.update({
              where: { id: session.accountId },
              data: { displayName: nickname.data }
            })
            socket.data.session.account.displayName = nickname.data
          }
        }
      }
      next()
    } catch (error) {
      const ack = packet.at(-1)
      if (typeof ack === 'function')
        ack({
          ok: false,
          code: error instanceof PublicError ? error.code : 'SERVICE_UNAVAILABLE',
          error:
            error instanceof PublicError ? error.message : 'Dịch vụ đang bận. Vui lòng thử lại.'
        })
    }
  })
}
