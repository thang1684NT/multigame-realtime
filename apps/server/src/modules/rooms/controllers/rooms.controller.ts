import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createRoomsService } from '../services/rooms.application.service.js'
export function createRoomsController(
  context: HttpContext,
  service: ReturnType<typeof createRoomsService>
) {
  return {
    getRoomInvites: context.endpoint(service.getRoomInvites, true, true),
    getPartiesMine: context.endpoint(service.getPartiesMine),
    postParties: context.endpoint(service.postParties),
    postPartiesCodeJoin: context.endpoint(service.postPartiesCodeJoin),
    deletePartiesCode: context.endpoint(service.deletePartiesCode)
  }
}
