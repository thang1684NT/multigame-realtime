import type { HttpContext } from '../../shared/interfaces/application.interface.js'
import { createAuthController } from './controllers/auth.controller.js'
import { registerAuthRoutes } from './routes/auth.routes.js'
import { createAuthService } from './services/auth.application.service.js'
export function registerAuthModule(context: HttpContext) {
  registerAuthRoutes(context.router, createAuthController(context, createAuthService(context)))
}
