import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createUsersService } from '../services/users.application.service.js'
import { getProgress } from '../services/progress.service.js'
export function createUsersController(
  context: HttpContext,
  service: ReturnType<typeof createUsersService>
) {
  return {
    getMe: context.endpoint(service.getMe),
    getProgress: context.endpoint(getProgress(context.prisma)),
    patchMe: context.endpoint(service.patchMe),
    postMePassword: context.endpoint(service.postMePassword, true, true),
    getPlayers: context.endpoint(service.getPlayers),
    getPlayersId: context.endpoint(service.getPlayersId)
  }
}
