import type { Router } from 'express'
import type { createAuthController } from '../controllers/auth.controller.js'
export function registerAuthRoutes(
  router: Router,
  controller: ReturnType<typeof createAuthController>
) {
  router.post('/auth/guest', controller.postAuthGuest)
  router.post('/auth/register', controller.postAuthRegister)
  router.post('/auth/login', controller.postAuthLogin)
  router.post('/auth/logout', controller.postAuthLogout)
}
