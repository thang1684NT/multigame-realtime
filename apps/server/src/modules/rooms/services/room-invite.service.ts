import type { Account, PrismaClient } from '@prisma/client'
import type { VirtualJoinTerms } from '@multigame/contracts'
import { PublicError, hasDatabaseCode } from '../../../shared/errors/public.error.js'
import { accountEvents } from '../../auth/services/auth.service.js'
import { outcome } from '../../games/services/match-result.service.js'
import { RoomInviteRepository } from '../repositories/room-invite.repository.js'
import { LobbyStore, xuStakeApplicable, type ActiveRoom } from './room.service.js'
import { XuService } from '../../xu/xu.service.js'
import { fundRoom, withAdmissionDraft, writeWithRoom } from './room-escrow.service.js'
import { XU_DEFAULT_STAKE } from '../../xu/xu.constants.js'
import { virtualJoinError } from './virtual-join-terms.js'

function fail(status: number, code: string, message: string): never {
  throw new PublicError(status, code, message)
}
export class RoomInvites {
  private readonly repository: RoomInviteRepository
  constructor(
    private readonly prisma: PrismaClient,
    private readonly store: LobbyStore
  ) {
    this.repository = new RoomInviteRepository(prisma)
  }
  async assertNotBlocked(accountId: string, room: ActiveRoom) {
    const ids = [...room.players, ...(room.spectators ?? [])]
      .map((player) => player.accountId)
      .filter((id): id is string => Boolean(id) && id !== accountId)
    if (!ids.length) return
    const count = await this.repository.friendshipCount({
      where: {
        status: 'BLOCKED',
        OR: [
          { lowId: accountId, highId: { in: ids } },
          { highId: accountId, lowId: { in: ids } }
        ]
      }
    })
    if (count) fail(403, 'ROOM_BLOCKED', 'Không thể tham gia phòng này vì quan hệ chặn người dùng.')
  }
  private async assertFriends(senderId: string, recipientId: string) {
    const [lowId, highId] = [senderId, recipientId].sort()
    const friendship = await this.repository.friendshipFindUnique({
      where: { lowId_highId: { lowId, highId } }
    })
    if (friendship?.status !== 'ACCEPTED')
      fail(403, 'FRIENDSHIP_REQUIRED', 'Chỉ mời bạn bè đã chấp nhận và chưa chặn nhau.')
  }
  async create(sender: Account, socketId: string, code: string, recipientId: string) {
    const room = this.store.getRoom(code)
    if (
      sender.isGuest ||
      !room?.id ||
      !room.players.some((player) => player.socketId === socketId && player.accountId === sender.id)
    )
      fail(403, 'INVITE_FORBIDDEN', 'Chỉ người chơi đã đăng ký trong phòng được mời bạn.')
    if (recipientId === sender.id) fail(400, 'INVALID_RECIPIENT', 'Không thể tự mời chính mình.')
    const recipient = await this.repository.accountFindUnique({ where: { id: recipientId } })
    if (
      !recipient ||
      recipient.isGuest ||
      (recipient.bannedUntil && recipient.bannedUntil > new Date())
    )
      fail(404, 'RECIPIENT_UNAVAILABLE', 'Không thể mời tài khoản này.')
    await this.assertFriends(sender.id, recipientId)
    await this.assertNotBlocked(recipientId, room)
    if (
      [...room.players, ...(room.spectators ?? [])].some(
        (player) => player.accountId === recipientId
      )
    )
      fail(409, 'ALREADY_IN_ROOM', 'Bạn này đã ở trong phòng.')
    const key = { roomId: room.id, senderId: sender.id, recipientId }
    const previous = await this.repository.roomInviteFindUnique({
      where: { roomId_senderId_recipientId: key }
    })
    if (previous?.status === 'PENDING' && previous.expiresAt > new Date())
      return { id: previous.id, status: previous.status, expiresAt: previous.expiresAt }
    const result = await this.repository
      .transaction(async (tx) => {
        await tx.liveRoomUpsert({
          where: { id: room.id! },
          update: { name: room.name, game: room.game },
          create: { id: room.id!, code: room.code, name: room.name, game: room.game }
        })
        if (previous) {
          const changed = await tx.roomInviteUpdateMany({
            where: { id: previous.id, status: previous.status, updatedAt: previous.updatedAt },
            data: { status: 'PENDING', expiresAt: new Date(Date.now() + 15 * 60_000) }
          })
          if (!changed.count)
            return {
              invite: await tx.roomInviteFindUniqueOrThrow({
                where: { roomId_senderId_recipientId: key }
              }),
              notification: null
            }
        }
        const invite = previous
          ? await tx.roomInviteFindUniqueOrThrow({ where: { id: previous.id } })
          : await tx.roomInviteCreate({
              data: { ...key, expiresAt: new Date(Date.now() + 15 * 60_000) }
            })
        const notification = await tx.notificationCreate({
          data: {
            accountId: recipientId,
            text: `${sender.displayName} mời bạn vào ${room.name}.`,
            payload: { kind: 'ROOM_INVITE', roomCode: room.code, inviteId: invite.id }
          }
        })
        return { invite, notification }
      })
      .catch(async (error) => {
        if (hasDatabaseCode(error, 'P2002'))
          return {
            invite: await this.repository.roomInviteFindUniqueOrThrow({
              where: { roomId_senderId_recipientId: key }
            }),
            notification: null
          }
        throw error
      })
    if (result.notification)
      accountEvents.emit('notification', {
        accountId: recipientId,
        id: result.notification.id,
        kind: 'ROOM_INVITE',
        inviteId: result.invite.id,
        roomCode: room.code
      })
    return {
      id: result.invite.id,
      status: result.invite.status,
      expiresAt: result.invite.expiresAt
    }
  }
  async list(accountId: string) {
    const rows = await this.repository.roomInviteFindMany({
      where: { recipientId: accountId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 50,
      include: {
        room: { select: { code: true, name: true, game: true } },
        sender: { select: { id: true, displayName: true, username: true, avatarUrl: true } }
      }
    })
    return rows.map((row) => {
      const room = this.store.getRoom(row.room.code),
        available = room?.id === row.roomId
      return {
        id: row.id,
        status: row.status === 'PENDING' && row.expiresAt <= new Date() ? 'EXPIRED' : row.status,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        sender: row.sender,
        room: row.room,
        available,
        locked: available ? Boolean(room.settings?.locked) : false,
        hasPassword: available ? Boolean(room.passwordHash) : false
      }
    })
  }
  async respond(
    account: Account,
    socketId: string,
    input: {
      inviteId: string
      action: 'ACCEPT' | 'DECLINE'
      confirmedTerms?: VirtualJoinTerms
      password?: string
      spectator?: boolean
    }
  ) {
    const invite = await this.repository.roomInviteFindUnique({
      where: { id: input.inviteId },
      include: { room: { select: { code: true } } }
    })
    if (!invite || invite.recipientId !== account.id || account.isGuest)
      fail(404, 'INVITE_NOT_FOUND', 'Không tìm thấy lời mời của bạn.')
    const room = this.store.getRoom(invite.room.code)
    if (
      input.action === 'ACCEPT' &&
      invite.status === 'ACCEPTED' &&
      room?.id === invite.roomId &&
      this.store.getSocketRoomCode(socketId) === room.code
    )
      return { room, leftPrevious: null }
    if (input.action === 'DECLINE' && invite.status === 'DECLINED')
      return { declined: true as const }
    if (invite.status !== 'PENDING') fail(409, 'INVITE_CONSUMED', 'Lời mời đã được xử lý.')
    if (invite.expiresAt <= new Date()) {
      await this.repository.roomInviteUpdateMany({
        where: { id: invite.id, status: 'PENDING', updatedAt: invite.updatedAt },
        data: { status: 'EXPIRED' }
      })
      fail(410, 'INVITE_EXPIRED', 'Lời mời đã hết hạn.')
    }
    if (input.action === 'DECLINE') {
      const changed = await this.repository.roomInviteUpdateMany({
        where: { id: invite.id, recipientId: account.id, status: 'PENDING', updatedAt: invite.updatedAt },
        data: { status: 'DECLINED' }
      })
      if (!changed.count) fail(409, 'INVITE_CONFLICT', 'Lời mời vừa thay đổi, hãy tải lại.')
      return { declined: true as const }
    }
    if (!room || room.id !== invite.roomId)
      fail(410, 'ROOM_UNAVAILABLE', 'Phòng của lời mời đã đóng.')
    if (!room.players.some((player) => player.accountId === invite.senderId))
      fail(410, 'INVITER_LEFT', 'Người mời đã rời phòng.')
    await this.assertFriends(invite.senderId, account.id)
    await this.assertNotBlocked(account.id, room)
    const takingSeat = !input.spectator && this.store.getSocketRoomCode(socketId) !== room.code
    if (takingSeat) {
      const error = virtualJoinError(room, input.confirmedTerms)
      if (error) fail(409, 'AI_CONFIRMATION_REQUIRED', error)
    }
    if (takingSeat && !(room.game === 'UNO' && room.players.length >= 2) && xuStakeApplicable(room.game, room.settings?.mode, room.settings?.botPractice)) {
      await new XuService(this.prisma).requireXuBalance(account.id, room.settings?.xuStake ?? XU_DEFAULT_STAKE)
    }
    const currentCode = this.store.getSocketRoomCode(socketId),
      current = currentCode ? this.store.getRoom(currentCode) : undefined
    if (
      current?.matchId &&
      !outcome(current) &&
      current.players.some((player) => player.socketId === socketId)
    )
      fail(409, 'ACTIVE_MATCH', 'Hãy rời ván hiện tại trước khi nhận lời mời.')
    return withAdmissionDraft(this.prisma, this.store, socketId, room.code, async () => {
      const destination = this.store.getRoom(room.code)
      if (destination?.id !== invite.roomId) fail(410, 'ROOM_UNAVAILABLE', 'Phòng của lời mời đã đóng.')
      if (!input.spectator && currentCode !== room.code) {
        const error = virtualJoinError(destination, input.confirmedTerms)
        if (error) fail(409, 'AI_CONFIRMATION_REQUIRED', error)
      }
      const joined = this.store.joinRoom({
        socketId,
        code: room.code,
        nickname: account.displayName,
        password: input.password,
        spectator: input.spectator,
        accountId: account.id
      })
      if (!joined.ok) fail(409, 'ROOM_ADMISSION_DENIED', joined.error)
      const member = this.store.member(socketId)
      if (!member) fail(409, 'ROOM_ADMISSION_DENIED', 'Không thể tham gia phòng.')
      member.accountId = account.id
      if (destination.game === 'MEONO' && account.avatarUrl) member.avatarPath = account.avatarUrl
      member.registered = !account.isGuest
      member.connected = true
      // Claim this issuance together with both room events and the wallet holds.
      // Failed funding or a concurrent cancellation discards both membership drafts.
      await writeWithRoom(this.prisma, async tx => {
        const claim = await tx.roomInvite.updateMany({
          where: { id: invite.id, recipientId: account.id, status: 'PENDING', updatedAt: invite.updatedAt,
            expiresAt: { gt: new Date() } },
          data: { status: 'ACCEPTED' }
        })
        if (!claim.count) fail(409, 'INVITE_CONFLICT', 'Lời mời vừa thay đổi, hãy tải lại.')
      })
      if (!input.spectator && currentCode !== room.code) await fundRoom(this.prisma, joined.room)
      return { room: joined.room, leftPrevious: joined.leftPrevious }
    })
  }
}
