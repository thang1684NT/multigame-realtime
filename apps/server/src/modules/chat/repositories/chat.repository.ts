import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import type { ActiveRoom, ChatMessage } from '../../rooms/services/room.service.js'

export class ChatRepository {
  private readonly roomIds = new WeakMap<ActiveRoom, string>()
  constructor(private readonly prisma: PrismaClient) {}

  private roomId(room: ActiveRoom) {
    if (room.id) return room.id
    let id = this.roomIds.get(room)
    if (!id) {
      id = randomUUID()
      this.roomIds.set(room, id)
    }
    return id
  }

  async save(
    room: ActiveRoom,
    message: ChatMessage,
    clientMessageId: string
  ): Promise<ChatMessage> {
    const roomId = this.roomId(room)
    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.liveRoom.upsert({
        where: { id: roomId },
        update: {},
        create: { id: roomId, code: room.code, name: room.name, game: room.game }
      })
      const byId = await tx.chatMessage.findUnique({ where: { id: message.id } })
      if (byId) {
        if (byId.deletedAt || byId.roomId !== roomId || byId.text !== message.text)
          throw new Error('Message conflict')
        return byId
      }
      const identity =
        [...room.players, ...(room.spectators ?? [])].find(
          (player) => player.socketId === message.senderSocketId
        )?.accountId ?? message.senderSocketId
      const key = { roomId, senderSocketId: identity, clientMessageId }
      const existing = await tx.chatMessage.findUnique({
        where: { roomId_senderSocketId_clientMessageId: key }
      })
      if (existing && (existing.deletedAt || existing.text !== message.text))
        throw new Error('Message ID conflict')
      return tx.chatMessage.upsert({
        where: { roomId_senderSocketId_clientMessageId: key },
        update: {},
        create: {
          ...key,
          id: message.id,
          nickname: message.nickname,
          text: message.text,
          kind: message.kind ?? (message.senderSocketId === 'system' ? 'SYSTEM' : 'CHAT'),
          sentAt: new Date(message.sentAt)
        }
      })
    })
    return {
      id: saved.id,
      senderSocketId: message.senderSocketId,
      nickname: saved.nickname,
      text: saved.text,
      sentAt: saved.sentAt.toISOString()
    }
  }

  async history(room: ActiveRoom, before?: string, viewerId?: string): Promise<ChatMessage[]> {
    const roomId = this.roomId(room)
    const cursor = before
      ? await this.prisma.chatMessage.findFirst({ where: { id: before, roomId } })
      : null
    if (before && !cursor) return []
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        roomId,
        deletedAt: null,
        ...(cursor
          ? {
              OR: [
                { sentAt: { lt: cursor.sentAt } },
                { sentAt: cursor.sentAt, id: { lt: cursor.id } }
              ]
            }
          : {})
      },
      include: { reactions: true },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
      take: 50
    })
    return rows.reverse().map((row) => ({
      id: row.id,
      senderSocketId:
        [...room.players, ...(room.spectators ?? [])].find(
          (player) => player.accountId === row.senderSocketId
        )?.socketId ?? row.senderSocketId,
      nickname: row.nickname,
      text: row.text,
      sentAt: row.sentAt.toISOString(),
      kind: row.kind,
      reactions: row.reactions.reduce<Record<string, number>>((counts, reaction) => {
        counts[reaction.emoji] = (counts[reaction.emoji] ?? 0) + 1
        return counts
      }, {}),
      selfReactions: row.reactions
        .filter((reaction) => reaction.actorId === viewerId)
        .map((reaction) => reaction.emoji)
    }))
  }
}
