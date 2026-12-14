import { z } from 'zod'
import type { GatewayContext } from '../events/gateway-context.js'
import { codeSchema } from '../events/room.schemas.js'
export function registerChatGateway(context: GatewayContext) {
  const { io, prisma, session, handle, roomFor } = context
  handle(
    'chat:react',
    z.strictObject({
      ...codeSchema.shape,
      messageId: z.string().uuid(),
      emoji: z.enum(['👍', '❤️', '😂', '🎉', '😮'])
    }),
    async (input) => {
      const room = roomFor(input.code)
      if (!room.id) throw new Error('Phòng chưa sẵn sàng.')
      const message = await prisma.chatMessage.findFirst({
        where: { id: input.messageId, roomId: room.id, deletedAt: null }
      })
      if (!message) throw new Error('Không tìm thấy tin nhắn.')
      const key = { messageId: message.id, actorId: session.accountId, emoji: input.emoji }
      const previous = await prisma.chatReaction.findUnique({
        where: { messageId_actorId_emoji: key }
      })
      if (previous) await prisma.chatReaction.delete({ where: { id: previous.id } })
      else await prisma.chatReaction.create({ data: key })
      const reactions = await prisma.chatReaction.findMany({ where: { messageId: message.id } })
      const counts = reactions.reduce<Record<string, number>>((values, reaction) => {
        values[reaction.emoji] = (values[reaction.emoji] ?? 0) + 1
        return values
      }, {})
      const live = room.messages.find((value) => value.id === message.id)
      if (live) live.reactions = counts
      for (const player of [...room.players, ...(room.spectators ?? [])])
        io.to(player.socketId).emit('chat:reaction', {
          id: message.id,
          reactions: counts,
          selfReactions: reactions
            .filter((reaction) => reaction.actorId === player.accountId)
            .map((reaction) => reaction.emoji)
        })
    }
  )
}
