import type { HttpContext } from '../../../shared/interfaces/application.interface.js'
import type { createAuthService } from '../services/auth.application.service.js'
export function createAuthController(
  context: HttpContext,
  service: ReturnType<typeof createAuthService>
) {
  return {
    postAuthGuest: context.endpoint(service.postAuthGuest, false),
    postAuthRegister: context.endpoint(service.postAuthRegister, false),
    postAuthLogin: context.endpoint(service.postAuthLogin, false),
    postAuthLogout: context.endpoint(service.postAuthLogout, false)
  }
}
