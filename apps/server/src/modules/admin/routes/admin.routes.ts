import type { Router } from 'express'
import type { createAdminController } from '../controllers/admin.controller.js'
// Reports review, bans, seasons and stats live in admin-management.routes.ts (AdminManagementService/AdminOperationsService).
export function registerAdminRoutes(
  router: Router,
  controller: ReturnType<typeof createAdminController>
) {
  router.post('/reports', controller.postReports)
  router.patch('/admin/catalog', controller.patchAdminCatalog)
  router.post('/admin/words', controller.postAdminWords)
  router.post('/admin/chat-filter', controller.postAdminChatFilter)
}
