import { createRoomSchema, joinRoomSchema } from '../events/room.schemas.js'
import type { RedisConnection } from '../../config/redis.config.js'
import type { Accounts } from '../../modules/auth/services/auth.service.js'
import { outcome } from '../../modules/games/services/match-result.service.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { blockedByMaintenance, maintenanceMessage } from '../../modules/admin/services/platform-notices.js'
import type { GatewayContext } from '../events/gateway-context.js'
import { realtimeMetrics } from '../../infrastructure/observability/realtime.metrics.js'
import { withDeadline } from '../../modules/auth/services/session-cache.js'
import { runtimeKey } from '../../infrastructure/cache/shared-runtime.js'
import { accountPacketLimiter, LOCAL_PACKET_QUOTAS, REDIS_PACKET_QUOTAS, REDIS_QUOTA_TIMEOUT_MS } from '../packet-quotas.js'
export function installPacketMiddleware(
  context: Pick<
    GatewayContext,
    'socket' | 'session' | 'store' | 'prisma' | 'invites' | 'enabledGames'
  > & {
    accounts: Accounts
    redis: RedisConnection | null
  }
) {
  const { socket, session, store, prisma, invites, accounts, redis, enabledGames } =
    context
  socket.use(async (packet, next) => {
    const endMiddleware = realtimeMetrics.time('packet_middleware', { event: String(packet[0]) })
    try {
      {
        const valid = await accounts.session(socket.data.token, { cached: true })
        if (!valid) {
          next(new Error('Phiên hết hạn.'))
          socket.disconnect(true)
          return
        }
        socket.data.session = valid
      }
      const event = packet[0] as string
      const quota = LOCAL_PACKET_QUOTAS[event]
      if (quota && !accountPacketLimiter.consume(session.accountId, event, ...quota)) {
        const ack = packet.at(-1)
        if (typeof ack === 'function') ack({ ok: false, code: 'RATE_LIMITED', error: 'Thao tác quá nhanh, vui lòng chờ.' })
        return
      }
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
      const member = store.member(socket.id)
      if (member?.muted && ['chat:send', 'chat:react'].includes(event)) {
        const ack = packet.at(-1)
        if (typeof ack === 'function') ack({ ok: false, error: 'Bạn đang bị tắt chat.' })
        return
      }
      if (redis && REDIS_PACKET_QUOTAS[event]) {
        const [max, seconds] = REDIS_PACKET_QUOTAS[event]
        const count = await realtimeMetrics.measure('redis_rate_limit', { event }, () => withDeadline(redis.eval(
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
          {
            keys: [runtimeKey('limit', session.accountId, event)],
            arguments: [String(seconds)]
          }
        ), REDIS_QUOTA_TIMEOUT_MS, 'Quota store unavailable'))
        if (!Number.isFinite(Number(count))) throw new Error('Quota store returned invalid count')
        if (Number(count) > max) {
          const ack = packet.at(-1)
          if (typeof ack === 'function')
            ack({ ok: false, code: 'RATE_LIMITED', error: 'Thao tác quá nhanh, vui lòng chờ.' })
          return
        }
      }
      if (
        ['room:create', 'room:join'].includes(event) &&
        packet[1] &&
        typeof packet[1] === 'object'
      ) {
        const account = socket.data.session.account
        if (!account.isGuest) packet[1].nickname = account.displayName
        const parsed = (event === 'room:join' ? joinRoomSchema : createRoomSchema).safeParse(packet[1])
        if (!parsed.success) {
          const ack = packet.at(-1)
          if (typeof ack === 'function') ack({ ok: false, error: parsed.error.issues[0]?.message ?? 'Dữ liệu phòng không hợp lệ.' })
          return
        }
        if ('code' in parsed.data) {
          const room = store.getRoom(parsed.data.code)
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
        if (account.isGuest && parsed.data.nickname !== account.displayName) {
          await prisma.account.update({
            where: { id: session.accountId },
            data: { displayName: parsed.data.nickname }
          })
          account.displayName = parsed.data.nickname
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
    } finally { endMiddleware() }
  })
}
