import { z } from 'zod'
import { meoAction, playMeo } from '../../game-engines/meono/meono.engine.js'
import { PublicError } from '../../shared/errors/public.error.js'
import { codeSchema } from '../events/room.schemas.js'
import type { GatewayContext } from '../events/gateway-context.js'

const command = z.strictObject({ ...codeSchema.shape, matchId: z.string().uuid(), clientActionId: z.string().uuid(),
  revision: z.number().int().nonnegative(), action: meoAction })

export function registerMeoGateway({ handle, socket, roomFor }: GatewayContext) {
  handle('meono:action', command, input => {
    const room = roomFor(input.code)
    const game = room.meoState
    if (room.game !== 'MEONO' || !game || room.matchId !== input.matchId || game.revision !== input.revision)
      throw new PublicError(409, 'MEONO_STALE', 'Bàn đã thay đổi. Đang đồng bộ lại.')
    if (!room.players.some(p => p.socketId === socket.id && p.connected !== false))
      throw new PublicError(403, 'MEONO_SEAT', 'Bạn không có ghế trong ván này.')
    try {
      playMeo(game, socket.id, input.action)
      return { revision: game.revision }
    } catch (error) {
      if (error instanceof PublicError) throw error
      console.error('Mèo Nổ: không thể áp dụng lượt', { matchId: room.matchId, revision: input.revision })
      throw new PublicError(500, 'MEONO_ACTION', 'Không thể thực hiện lượt. Hãy thử lại.')
    }
  })
}
