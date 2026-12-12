import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createAdminService } from '../services/admin.application.service.js'
export function createAdminController(
  context: HttpContext,
  service: ReturnType<typeof createAdminService>
) {
  return {
    postReports: context.endpoint(service.postReports),
    patchAdminCatalog: context.endpoint(service.patchAdminCatalog, true, true, true),
    postAdminWords: context.endpoint(service.postAdminWords, true, true, true),
    postAdminChatFilter: context.endpoint(service.postAdminChatFilter, true, true, true)
  }
}
