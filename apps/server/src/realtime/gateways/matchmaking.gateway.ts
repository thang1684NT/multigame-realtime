import { z } from 'zod'
import type { GatewayContext } from '../events/gateway-context.js'
export function registerMatchmakingGateway(context: GatewayContext) {
  const { io, store, prisma, socket, session, publish, handle, queued, enabledGames } = context
  handle('matchmaking:cancel', z.strictObject({}), () => {
    for (const [key, group] of queued) if (group.members.includes(socket.id)) queued.delete(key)
  })
  handle(
    'matchmaking:join',
    z.strictObject({
      game: z.enum(['CARO', 'CHESS', 'PICTIONARY']),
      mode: z.enum(['CASUAL', 'RANKED']),
      partyCode: z
        .string()
        .regex(/^[0-9A-F]{8}$/)
        .optional()
    }),
    async (input) => {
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
      if (
        input.mode === 'RANKED' &&
        members.some((id) => io.sockets.sockets.get(id)?.data.session.account.isGuest)
      )
        throw new Error('Ranked cần tài khoản đăng ký.')
      for (const [key, group] of queued)
        if (group.members.some((id) => members.includes(id))) queued.delete(key)
      queued.set(session.accountId, { ...input, members })
      const groups = [...queued.entries()]
        .filter(
          ([, group]) =>
            group.game === input.game &&
            group.mode === input.mode &&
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
      const leader = io.sockets.sockets.get(ids[0])!
      const { room } = store.createRoom({
        socketId: leader.id,
        nickname: leader.data.session.account.displayName,
        name: 'Ghép trận ' + input.game,
        game: input.game,
        visibility: 'PRIVATE',
        settings: { mode: input.mode }
      })
      for (const id of ids.slice(1)) {
        const candidate = io.sockets.sockets.get(id)!
        const result = store.joinRoom({
          socketId: id,
          nickname: candidate.data.session.account.displayName,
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
      for (const [key] of selected) queued.delete(key)
      store.systemMessage(room, 'Đã tìm thấy trận. Chủ phòng có thể bắt đầu.')
      publish(room)
      return { waiting: false, code: room.code }
    }
  )
}
