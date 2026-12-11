import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createMatchHistoryService } from '../services/match-history.application.service.js'
export function createMatchHistoryController(
  context: HttpContext,
  service: ReturnType<typeof createMatchHistoryService>
) {
  return {
    getMatches: context.endpoint(service.getMatches),
    getMatchesId: context.endpoint(service.getMatchesId)
  }
}
