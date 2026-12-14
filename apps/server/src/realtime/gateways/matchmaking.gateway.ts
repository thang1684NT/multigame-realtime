import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { GatewayContext, QueueEntry } from '../events/gateway-context.js'
import { SocketRateLimiter } from '../socket-rate-limiter.js'
import { CHESS_CASUAL_DEFAULT, type ChessCasualClock } from '@multigame/contracts/chess'
import { XIANGQI_CASUAL_DEFAULT } from '@multigame/contracts/xiangqi'
import { UNO_MAX_PLAYERS, UNO_MIN_PLAYERS, UNO_RANKED_PLAYERS } from '@multigame/contracts/uno'
import { afterRoomCommit, type RoomRuntime } from '../room-runtime.js'
import { markMatchmakingCancelled, matchmakingCancelEpoch, runMatchmakingCommand } from '../../modules/rooms/services/ranked-ready.js'
import { XuService } from '../../modules/xu/xu.service.js'
import { fundRoom } from '../../modules/rooms/services/room-escrow.service.js'
const clockKey = (clock: ChessCasualClock = CHESS_CASUAL_DEFAULT) => `${clock.timeSeconds}:${clock.increment}:${clock.turnSeconds}`

type Group = [string, QueueEntry]
const pairing = new WeakSet<QueueEntry>()

// Keep parties together and always include the caller. A waiting trio must not prevent 2+2.
function selectUnoGroups(groups: Group[], joining: Group, min: number) {
  const needed = min - joining[1].members.length
  if (needed <= 0) return [joining]
  const fits = new Map<number, Group[]>([[0, []]])
  for (const group of groups) {
    if (group[1] === joining[1] || pairing.has(group[1])) continue
    const size = group[1].members.length
    for (let count = needed; count >= size; count--) {
      const previous = fits.get(count - size)
      if (previous && !fits.has(count)) fits.set(count, [...previous, group])
    }
    if (fits.has(needed)) break
  }
  return [...fits.get(Math.max(...fits.keys()))!, joining]
}

export function registerMatchmakingGateway(context: GatewayContext) {
  const { io, store, prisma, socket, session, publish, handle, queued, enabledGames } = context
  const rateLimiter = new SocketRateLimiter()
  let joinSequence = 0
  handle('matchmaking:cancel', z.strictObject({}), () => {
    markMatchmakingCancelled(queued, session.accountId)
    for (const [key, group] of queued) if (group.members.includes(socket.id)) queued.delete(key)
  })
  handle(
    'matchmaking:join',
    z.strictObject({
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY', 'XIANGQI', 'UNO', 'MEONO']),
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
      const sequence = ++joinSequence
      const epoch = matchmakingCancelEpoch(queued, session.accountId)
      const uno = input.game === 'UNO'
      const meo = input.game === 'MEONO'
      if (meo && input.mode !== 'CASUAL') throw new Error('Mèo Nổ chỉ có chế độ chơi vui.')
      const rankedUno = uno && input.mode === 'RANKED'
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
          .map(id => id === session.accountId ? socket.id : [...io.sockets.sockets.values()].find(
            candidate => candidate.data.session?.accountId === id
          )?.id ?? '')
        if (uno && !members.includes(socket.id)) throw new Error('Tổ đội vừa thay đổi. Hãy tải lại.')
        if (members.some((id) => !id)) throw new Error('Mọi thành viên party phải đang kết nối.')
      }
      const max = input.game === 'PICTIONARY' ? 8 : meo ? 5 : uno ? (rankedUno ? UNO_RANKED_PLAYERS : UNO_MAX_PLAYERS) : 2,
        min = input.game === 'PICTIONARY' ? 3 : rankedUno ? UNO_RANKED_PLAYERS : uno ? UNO_MIN_PLAYERS : 2
      if (members.length > max) throw new Error('Party có quá nhiều người cho game này.')
      if (members.some((id) => store.getSocketRoomCode(id)))
        throw new Error('Hãy rời phòng hiện tại trước khi tìm trận.')
      if (input.pool && (input.game !== 'CHESS' || input.mode !== 'RANKED'))
        throw new Error('Thể thức chỉ dành cho cờ vua xếp hạng.')
      if (input.variant && input.game !== 'XIANGQI') throw new Error('Biến thể chỉ dành cho cờ tướng.')
      if (input.clock && (!['CHESS', 'XIANGQI'].includes(input.game) || input.mode !== 'CASUAL')) throw new Error('Đồng hồ tùy chỉnh chỉ dành cho cờ vua và cờ tướng chơi vui.')
      const xuStake = input.mode === 'CASUAL' && ['CARO', 'CHESS', 'XIANGQI', 'UNO'].includes(input.game) ? input.xuStake ?? 200 : undefined
      if (input.xuStake !== undefined && xuStake === undefined) throw new Error('Đặt Xu chỉ dành cho trận thường Caro, Cờ vua, Cờ tướng và MỘT!.')
      const unoGroup = uno && members.length > UNO_MIN_PLAYERS
      if (xuStake !== undefined && !unoGroup) {
        const xu = new XuService(prisma)
        for (const memberId of members) {
          const memberAccountId = io.sockets.sockets.get(memberId)?.data.session?.accountId as string | undefined
          if (memberAccountId) await xu.requireXuBalance(memberAccountId, xuStake)
        }
      }
      if (uno && (sequence !== joinSequence || epoch !== matchmakingCancelEpoch(queued, session.accountId) ||
          members.some(id => !io.sockets.sockets.get(id)?.connected))) return { waiting: false, cancelled: true }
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
      const occupiedAccounts = () => new Set(store.allRooms().flatMap(room =>
        [...room.players, ...(room.spectators ?? [])].map(player => player.accountId)))
      const accountOf = (id: string) => io.sockets.sockets.get(id)?.data.session?.accountId as string | undefined
      const occupied = uno ? occupiedAccounts() : undefined
      const unavailable = (id: string) => !io.sockets.sockets.get(id)?.connected || !accountOf(id) ||
        store.getSocketRoomCode(id) || occupied?.has(accountOf(id))
      if (uno && members.some(unavailable)) throw new Error('Hãy rời phòng hiện tại trước khi tìm trận.')
      const accounts = new Set(members.map(accountOf))
      for (const [key, group] of queued) {
        if (group.members.some(id => members.includes(id) || (uno && accounts.has(accountOf(id)))) ||
            (uno && group.game === 'UNO' && group.members.some(unavailable))) queued.delete(key)
      }
      if (uno && queued.size >= 500) throw new Error('Hàng đợi đã đầy.')
      const entry: QueueEntry = { ...input, members, ...(input.game === 'XIANGQI' ? { variant: input.variant ?? 'OPEN' } : {}) }
      queued.set(session.accountId, entry)
      const groups = [...queued.entries()]
        .filter(
          ([, group]) =>
            group.game === input.game &&
            group.mode === input.mode &&
            (input.game !== 'XIANGQI' || (group.variant ?? 'OPEN') === (input.variant ?? 'OPEN')) &&
            (input.game !== 'CHESS' || clockKey(group.clock) === clockKey(input.clock)) &&
            (input.game !== 'XIANGQI' || clockKey(group.clock ?? XIANGQI_CASUAL_DEFAULT) === clockKey(input.clock ?? XIANGQI_CASUAL_DEFAULT)) &&
            (group.xuStake ?? (group.mode === 'CASUAL' && ['CARO', 'CHESS', 'XIANGQI', 'UNO'].includes(group.game) ? 200 : undefined)) === xuStake &&
            group.members.every((id) => io.sockets.sockets.has(id))
        )
      const selected: Group[] = uno ? selectUnoGroups(groups, [session.accountId, entry], min) : []
      const ids = selected.flatMap(([, group]) => group.members)
      if (!uno) {
        groups.sort((a, b) => b[1].members.length - a[1].members.length)
        for (const group of groups)
          if (ids.length + group[1].members.length <= max) {
            selected.push(group)
            ids.push(...group[1].members)
          }
      }
      if (ids.length < min) return { waiting: true, players: ids.length }
      const identities = ids.map(
        (id) => io.sockets.sockets.get(id)!.data.session.accountId as string
      )
      const createPairing = () => runMatchmakingCommand(socket.data.roomRuntime as RoomRuntime | undefined, {
        codes: [], actorId: session.accountId, actorIds: identities, event: 'matchmaking:paired',
        actionId: randomUUID(), payload: { game: input.game, mode: input.mode, accounts: identities }
      }, async () => {
        const active = uno ? occupiedAccounts() : undefined
        if (identities.some(id => active?.has(id)) || selected.some(([key, group]) => queued.get(key) !== group) ||
            ids.some((id, index) => !io.sockets.sockets.get(id)?.connected || store.getSocketRoomCode(id) ||
              (uno && accountOf(id) !== identities[index]) || (rankedUno && io.sockets.sockets.get(id)?.data.session.account.isGuest)))
          return { waiting: false, cancelled: true }
        const leader = io.sockets.sockets.get(ids[0])!
        const { room } = store.createRoom({
          socketId: leader.id,
          nickname: leader.data.session.account.displayName,
          name: 'Ghép trận ' + (uno ? 'MỘT!' : meo ? 'Mèo Nổ' : input.game),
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
          if (meo) member.avatarPath = candidate.data.session.account.avatarUrl ?? undefined
          member.registered = !candidate.data.session.account.isGuest
          member.connected = true
          member.ready = true
          void candidate.join(room.code)
        }
        room.pairedRoom = true
        if (xuStake !== undefined && !unoGroup) await fundRoom(prisma, room)
        for (const [key, group] of selected) afterRoomCommit(() => { if (queued.get(key) === group) queued.delete(key) })
        store.systemMessage(room, 'Đã tìm thấy trận. Chủ phòng có thể bắt đầu.')
        publish(room)
        return { waiting: false, code: room.code }
      })
      // Reserve before the first async lookup so simultaneous joins can fill a second table.
      if (uno) for (const [, group] of selected) pairing.add(group)
      try {
        if (new Set(identities).size !== identities.length) throw new Error('Không ghép cùng tài khoản với nhau.')
        const blocked = await prisma.friendship.findMany({
          where: { status: 'BLOCKED', lowId: { in: identities }, highId: { in: identities } }
        })
        if (blocked.length) throw new Error('Không thể ghép các người chơi đang chặn nhau.')
        const paired = await createPairing()
        if (uno && paired.cancelled && queued.get(session.accountId) === entry && !store.getSocketRoomCode(socket.id))
          return { waiting: true, players: members.length }
        return paired
      } catch (error) {
        if (uno && queued.get(session.accountId) === entry) queued.delete(session.accountId)
        throw error
      } finally {
        if (uno) for (const [, group] of selected) pairing.delete(group)
      }
    }
  )
}
