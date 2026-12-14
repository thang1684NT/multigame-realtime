import { z } from 'zod'
import { isOnline } from '../../../infrastructure/cache/presence.cache.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import type {
  ApplicationContext,
  ServiceOperation
} from '../../../shared/interfaces/application.interface.js'
import { accountEvents } from '../../auth/services/auth.service.js'
import { uuid } from '../../auth/validators/auth.schema.js'
import type { FriendshipsHttpRepository } from '../repositories/friendships.http.repository.js'
export function createFriendshipsService(
  context: ApplicationContext,
  repository: FriendshipsHttpRepository
) {
  const { store, accountPair } = context
  return {
    getFriends: (async (_req, _res, ctx) => {
      const records = await repository.friendship_findMany({
        where: { OR: [{ lowId: ctx.account.id }, { highId: ctx.account.id }] }
      })
      if (!records.length) return []
      const ids = records.map((record) =>
        record.lowId === ctx.account.id ? record.highId : record.lowId
      )
      const users = await repository.account_findMany({
        where: { id: { in: ids } },
        select: { id: true, username: true, displayName: true, avatarUrl: true, settings: true }
      })
      const usersById = new Map(users.map((user) => [user.id, user]))
      usersById.delete(ctx.account.id)
      const playingIds = new Set<string>()
      for (const room of store?.allRooms() ?? []) {
        if (room.status !== 'PLAYING') continue
        for (const player of room.players) {
          if (player.connected && player.accountId) playingIds.add(player.accountId)
        }
      }
      return records.map((record, index) => {
        const user = usersById.get(ids[index])
        const hidden = (user?.settings as { hideOnline?: boolean } | null)?.hideOnline
        return {
          ...record,
          player: user
            ? {
                id: user.id,
                username: user.username,
                displayName: user.displayName,
                avatarUrl: user.avatarUrl,
                status:
                  hidden || record.status === 'BLOCKED'
                    ? 'HIDDEN'
                    : isOnline(user.id)
                      ? playingIds.has(user.id)
                        ? 'IN_GAME'
                        : 'ONLINE'
                      : 'OFFLINE'
              }
            : null
        }
      })
    }) satisfies ServiceOperation,
    postFriends: (async (req, res, ctx) => {
      const { targetId } = z.strictObject({ targetId: uuid }).parse(req.body)
      const target = await repository.account_findUnique({ where: { id: targetId }, select: { isGuest: true } })
      if (!target || target.isGuest || targetId === ctx.account.id) {
        res.status(400)
        return { error: 'Người chơi không hợp lệ.' }
      }
      const pair = accountPair(ctx.account.id, targetId)
      const existing = await repository.friendship_findUnique({ where: { lowId_highId: pair } })
      if (existing) {
        res.status(409)
        return { error: 'Quan hệ bạn bè đã tồn tại hoặc đã bị chặn.' }
      }
      const { record, notification } = await repository.transaction(async tx => {
        const record = await tx.friendship.create({ data: { ...pair, requesterId: ctx.account.id } })
        const notification = await tx.notification.create({ data: {
          accountId: targetId, text: `${ctx.account.displayName} đã gửi lời mời kết bạn.`,
          payload: { kind: 'FRIEND_REQUEST', friendshipId: record.id }
        }, select: { id: true } })
        return { record, notification }
      })
      accountEvents.emit('notification', { accountId: targetId, id: notification.id, kind: 'FRIEND_REQUEST' })
      return record
    }) satisfies ServiceOperation,
    patchFriendsId: (async (req, res, ctx) => {
      const { action } = z
        .strictObject({ action: z.enum(['ACCEPT', 'DECLINE', 'BLOCK', 'REMOVE']) })
        .parse(req.body)
      const record = await repository.friendship_findUnique({
        where: { id: uuid.parse(req.params.id) }
      })
      if (!record || ![record.lowId, record.highId].includes(ctx.account.id))
        throw new PublicError(404, 'FRIENDSHIP_NOT_FOUND', 'Không tìm thấy lời mời.')
      if (
        ['ACCEPT', 'DECLINE'].includes(action) &&
        (record.status !== 'PENDING' || record.requesterId === ctx.account.id)
      )
        throw new PublicError(
          403,
          'FRIENDSHIP_FORBIDDEN',
          'Chỉ người nhận được chấp nhận hoặc từ chối lời mời đang chờ.'
        )
      if (record.status === 'BLOCKED' && record.requesterId !== ctx.account.id)
        throw new PublicError(403, 'FRIENDSHIP_FORBIDDEN', 'Không thể thay đổi quan hệ này.')
      const notification = await repository.transaction(async (tx) => {
        const where = { id: record.id, status: record.status, requesterId: record.requesterId }
        const changed = ['REMOVE', 'DECLINE'].includes(action)
          ? await tx.friendship.deleteMany({ where })
          : await tx.friendship.updateMany({
              where,
              data: {
                status: action === 'BLOCK' ? 'BLOCKED' : 'ACCEPTED',
                ...(action === 'BLOCK' ? { requesterId: ctx.account.id } : {})
              }
            })
        if (!changed.count)
          throw new PublicError(
            409,
            'FRIENDSHIP_CONFLICT',
            'Quan hệ bạn bè vừa thay đổi, hãy tải lại.'
          )
        if (action === 'BLOCK' || action === 'REMOVE')
          await tx.roomInvite.updateMany({
            where: {
              status: 'PENDING',
              OR: [
                { senderId: record.lowId, recipientId: record.highId },
                { senderId: record.highId, recipientId: record.lowId }
              ]
            },
            data: { status: 'CANCELLED' }
          })
        if (action === 'ACCEPT')
          return tx.notification.create({
            data: {
              accountId: record.requesterId,
              text: ctx.account.displayName + ' đã chấp nhận lời mời kết bạn.',
              payload: { kind: 'FRIEND_ACCEPTED', friendshipId: record.id }
            }
          })
        return null
      })
      if (notification)
        accountEvents.emit('notification', {
          accountId: record.requesterId,
          id: notification.id,
          kind: 'FRIEND_ACCEPTED'
        })
      return { ok: true }
    }) satisfies ServiceOperation
  }
}
