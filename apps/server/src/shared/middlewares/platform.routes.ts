import type { PrismaClient } from '@prisma/client'
import { registerAdminModule } from '../../modules/admin/admin.module.js'
import { registerCosmeticsModule } from '../../modules/cosmetics/cosmetics.module.js'
import { registerPaymentsModule } from '../../modules/payments/payments.module.js'
import { registerVirtualRoomsModule } from '../../modules/rooms/virtual-rooms.module.js'
import { registerAuthModule } from '../../modules/auth/auth.module.js'
import { registerFriendshipsModule } from '../../modules/friendships/friendships.module.js'
import { registerXuModule } from '../../modules/xu/xu.module.js'
import { registerGamesModule } from '../../modules/games/games.module.js'
import { registerLeaderboardModule } from '../../modules/leaderboard/leaderboard.module.js'
import { registerMatchHistoryModule } from '../../modules/match-history/match-history.module.js'
import { registerNotificationsModule } from '../../modules/notifications/notifications.module.js'
import { registerRoomsModule } from '../../modules/rooms/rooms.module.js'
import type { LobbyStore } from '../../modules/rooms/services/room.service.js'
import { registerUsersModule } from '../../modules/users/users.module.js'
import { createHttpContext } from './http.context.js'
export function createPlatformRouter(prisma: PrismaClient, store?: LobbyStore) {
  const context = createHttpContext(prisma, store)
  registerRoomsModule(context)
  registerGamesModule(context)
  registerAuthModule(context)
  registerUsersModule(context)
  registerFriendshipsModule(context)
  registerAdminModule(context)
  registerCosmeticsModule(context)
  registerXuModule(context)
  registerPaymentsModule(context)
  registerVirtualRoomsModule(context)
  registerNotificationsModule(context)
  registerLeaderboardModule(context)
  registerMatchHistoryModule(context)
  return context.router
}
