import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { GatewayContext } from '../events/gateway-context.js'
import { SocketRateLimiter } from '../socket-rate-limiter.js'
import { CHESS_CASUAL_DEFAULT, type ChessCasualClock } from '@multigame/contracts/chess'
import { XIANGQI_CASUAL_DEFAULT } from '@multigame/contracts/xiangqi'
import { afterRoomCommit, type RoomRuntime } from '../room-runtime.js'
import { markMatchmakingCancelled, runMatchmakingCommand } from '../../modules/rooms/services/ranked-ready.js'
import { XuService, autoEscrowRoom } from '../../modules/xu/xu.service.js'
const clockKey = (clock: ChessCasualClock = CHESS_CASUAL_DEFAULT) => `${clock.timeSeconds}:${clock.increment}:${clock.turnSeconds}`
export function registerMatchmakingGateway(context: GatewayContext) {
  const { io, store, prisma, socket, session, publish, handle, queued, enabledGames } = context
  const rateLimiter = new SocketRateLimiter()
  handle('matchmaking:cancel', z.strictObject({}), () => {
    markMatchmakingCancelled(queued, session.accountId)
    for (const [key, group] of queued) if (group.members.includes(socket.id)) queued.delete(key)
  })
  handle(
    'matchmaking:join',
    z.strictObject({
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI']),
      mode: z.enum(['CASUAL', 'RANKED']),
      pool: z.enum(['BLITZ', 'RAPID', 'LONG']).optional(),
      variant: z.enum(['OPEN', 'HIDDEN']).optional(),
      clock: z.strictObject({ timeSeconds: z.union([z.literal(-1), z.number().int().min(30).max(5400)]), increment: z.number().int().min(0).max(60), turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(300)]) }).optional(),
      xuStake: z.number().int().min(200).max(20000).optional(),
      partyCode: z
        .string()
        .regex(/^[0-9A-F]{8}$/)
        .optional()
    }),
    async (input) => {
      if (!rateLimiter.consume(socket.id, 'matchmaking:join', 10, 10000))
        throw new Error('Tìm trận quá nhanh, vui lòng chờ.')
      if (!enabledGames().includes(input.game)) throw new Error('Game đang tạm khóa.')
      let members = [socket.id]
      if (input.partyCode) {
        const party = await prisma.party.findUnique({
          where: { code: input.partyCode },
          include: { memberships: true }
        })
        if (!party || party.hostId !== session.accountId)
          throw new Error('Chỉ chủ party được tìm trận cho cả nhóm.')
        members = party.memberships
          .map((item) => item.accountId)
          .map(
            (id) =>
              [...io.sockets.sockets.values()].find(
                (candidate) => candidate.data.session?.accountId === id
              )?.id ?? ''
          )
        if (members.some((id) => !id)) throw new Error('Mọi thành viên party phải đang kết nối.')
      }
      const max = input.game === 'PICTIONARY' ? 8 : 2,
        min = input.game === 'PICTIONARY' ? 3 : 2
      if (members.length > max) throw new Error('Party có quá nhiều người cho game này.')
      if (members.some((id) => store.getSocketRoomCode(id)))
        throw new Error('Hãy rời phòng hiện tại trước khi tìm trận.')
      if (input.pool && (input.game !== 'CHESS' || input.mode !== 'RANKED'))
        throw new Error('Thể thức chỉ dành cho cờ vua xếp hạng.')
      if (input.variant && input.game !== 'XIANGQI') throw new Error('Biến thể chỉ dành cho cờ tướng.')
      if (input.clock && (!['CHESS', 'XIANGQI'].includes(input.game) || input.mode !== 'CASUAL')) throw new Error('Đồng hồ tùy chỉnh chỉ dành cho cờ vua và cờ tướng chơi vui.')
      const xuStake = input.mode === 'CASUAL' && ['CARO', 'CHESS', 'XIANGQI'].includes(input.game) ? input.xuStake ?? 200 : undefined
      if (input.xuStake !== undefined && xuStake === undefined) throw new Error('Đặt Xu chỉ dành cho trận thường Caro, Cờ vua và Cờ tướng.')
      if (xuStake !== undefined) {
        const xu = new XuService(prisma)
        for (const memberId of members) {
          const memberAccountId = io.sockets.sockets.get(memberId)?.data.session?.accountId as string | undefined
          if (memberAccountId) await xu.requireXuBalance(memberAccountId, xuStake)
        }
      }
      if (input.game === 'XIANGQI' && input.mode === 'RANKED') {
        if (session.account.isGuest) throw new Error('Xếp hạng cần tài khoản đăng ký.')
        if (members.length !== 1) throw new Error('Cờ tướng xếp hạng chỉ tìm trận đơn.')
        for (const [key, group] of queued) if (group.members.some(id => members.includes(id))) queued.delete(key)
        return context.xiangqiMatchmaking.join(session.accountId, socket.id, input.variant ?? 'OPEN')
      }
      if (input.game === 'CHESS' && input.mode === 'RANKED') {
        if (session.account.isGuest) throw new Error('Xếp hạng cần tài khoản đăng ký.')
        if (members.length !== 1) throw new Error('Cờ vua xếp hạng chỉ tìm trận đơn.')
        for (const [key, group] of queued)
          if (group.members.some(id => members.includes(id))) queued.delete(key)
        return context.chessMatchmaking.join(session.accountId, socket.id, input.pool ?? 'BLITZ')
      }
      if (
        input.mode === 'RANKED' &&
        members.some((id) => io.sockets.sockets.get(id)?.data.session.account.isGuest)
      )
        throw new Error('Ranked cần tài khoản đăng ký.')
      for (const [key, group] of queued)
        if (group.members.some((id) => members.includes(id))) queued.delete(key)
      queued.set(session.accountId, { ...input, members, ...(input.game === 'XIANGQI' ? { variant: input.variant ?? 'OPEN' } : {}) })
      const groups = [...queued.entries()]
        .filter(
          ([, group]) =>
            group.game === input.game &&
            group.mode === input.mode &&
            (input.game !== 'XIANGQI' || (group.variant ?? 'OPEN') === (input.variant ?? 'OPEN')) &&
            (input.game !== 'CHESS' || clockKey(group.clock) === clockKey(input.clock)) &&
            (input.game !== 'XIANGQI' || clockKey(group.clock ?? XIANGQI_CASUAL_DEFAULT) === clockKey(input.clock ?? XIANGQI_CASUAL_DEFAULT)) &&
            (group.xuStake ?? (group.mode === 'CASUAL' && ['CARO', 'CHESS', 'XIANGQI'].includes(group.game) ? 200 : undefined)) === xuStake &&
            group.members.every((id) => io.sockets.sockets.has(id))
        )
        .sort((a, b) => b[1].members.length - a[1].members.length)
      const selected: Array<[string, (typeof groups)[number][1]]> = [],
        ids: string[] = []
      for (const group of groups)
        if (ids.length + group[1].members.length <= max) {
          selected.push(group)
          ids.push(...group[1].members)
        }
      if (ids.length < min) return { waiting: true, players: ids.length }
      const identities = ids.map(
        (id) => io.sockets.sockets.get(id)!.data.session.accountId as string
      )
      if (new Set(identities).size !== identities.length)
        throw new Error('Không ghép cùng tài khoản với nhau.')
      const blocked = await prisma.friendship.findMany({
        where: { status: 'BLOCKED', lowId: { in: identities }, highId: { in: identities } }
      })
      if (blocked.length) throw new Error('Không thể ghép các người chơi đang chặn nhau.')
      return runMatchmakingCommand(socket.data.roomRuntime as RoomRuntime | undefined, {
        codes: [], actorId: session.accountId, actorIds: identities, event: 'matchmaking:paired',
        actionId: randomUUID(), payload: { game: input.game, mode: input.mode, accounts: identities }
      }, async () => {
        if (selected.some(([key, group]) => queued.get(key) !== group || group.members.some(id =>
          !io.sockets.sockets.get(id)?.connected || store.getSocketRoomCode(id))))
          return { waiting: false, cancelled: true }
        const leader = io.sockets.sockets.get(ids[0])!
        const { room } = store.createRoom({
          socketId: leader.id,
          nickname: leader.data.session.account.displayName,
          name: 'Ghép trận ' + input.game,
          game: input.game,
          visibility: 'PRIVATE',
          settings: { mode: input.mode, ...(xuStake !== undefined ? { xuStake } : {}), ...(input.game === 'CHESS' ? input.clock ?? CHESS_CASUAL_DEFAULT : {}), ...(input.game === 'XIANGQI' ? { xiangqiVariant: input.variant ?? 'OPEN', ...(input.clock ?? XIANGQI_CASUAL_DEFAULT) } : {}) }
        })
        for (const id of ids.slice(1)) {
          const candidate = io.sockets.sockets.get(id)!
          const displayName: string = candidate.data.session.account.displayName
          let nickname = displayName
          for (let suffix = 2; room.players.some(player => player.nickname.toLocaleLowerCase('vi-VN') === nickname.toLocaleLowerCase('vi-VN')); suffix++)
            nickname = displayName.slice(0, 19) + ' · ' + suffix
          const result = store.joinRoom({
            socketId: id,
            nickname,
            code: room.code
          })
          if (!result.ok) throw new Error(result.error)
        }
        for (const id of ids) {
          const candidate = io.sockets.sockets.get(id)!,
            member = store.member(id)!
          member.accountId = candidate.data.session.accountId
          member.registered = !candidate.data.session.account.isGuest
          member.connected = true
          member.ready = true
          void candidate.join(room.code)
        }
        room.pairedRoom = true
        if (xuStake !== undefined) {
          const escrowed = await autoEscrowRoom(prisma, room)
          if (escrowed) {
            room.xuStakeId = escrowed.stakeId
            room.xuLocked = escrowed.status === 'HELD'
            if (room.settings) room.settings.xuAcceptedBy = escrowed.acceptedAccountIds
          }
        }
        for (const [key, group] of selected) afterRoomCommit(() => { if (queued.get(key) === group) queued.delete(key) })
        store.systemMessage(room, 'Đã tìm thấy trận. Chủ phòng có thể bắt đầu.')
        publish(room)
        return { waiting: false, code: room.code }
      })
    }
  )
}
