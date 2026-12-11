import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createGamesService } from '../services/games.application.service.js'
export function createGamesController(
  context: HttpContext,
  service: ReturnType<typeof createGamesService>
) {
  return {
    getCatalog: context.endpoint(service.getCatalog, false)
  }
}
