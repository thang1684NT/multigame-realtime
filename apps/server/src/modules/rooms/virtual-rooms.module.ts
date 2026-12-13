import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { requireAdmin } from '../cosmetics/cosmetics.service.js'
import { virtualRoomsPerGameFromEnv } from './services/virtual-rooms.service.js'

/** Admin visibility for system-seeded casual rooms (test/lobby seeding, disabled by default). */
export function registerVirtualRoomsModule(context: HttpContext) {
  const { router, endpoint, store } = context
  router.get('/admin/virtual-rooms', endpoint(async (_req, _res, ctx) => {
    requireAdmin(ctx.account)
    const rooms = (store?.allRooms() ?? [])
      .filter(room => room.virtualRoom)
      .map(room => {
        const bot = room.players.find(player => player.isBot)
        return {
          code: room.code,
          game: room.game,
          status: room.status,
          nickname: bot?.nickname ?? '',
          elo: bot?.botElo ?? null,
          variant: room.settings?.xiangqiVariant ?? null,
          expiresAt: room.virtualExpiresAt ?? null,
          players: room.players.length
        }
      })
    return { perGame: virtualRoomsPerGameFromEnv(), rooms }
  }, true, true, true))
}
