import type { Router } from 'express'
import type { createAdminController } from '../controllers/admin.controller.js'
export function registerAdminRoutes(
  router: Router,
  controller: ReturnType<typeof createAdminController>
) {
  router.post('/reports', controller.postReports)
  router.get('/admin/overview', controller.getAdminOverview)
  router.patch('/admin/reports/:id', controller.patchAdminReportsId)
  router.post('/admin/messages/:id/hide', controller.postAdminMessagesIdHide)
  router.post('/admin/ban', controller.postAdminBan)
  router.post('/admin/seasons', controller.postAdminSeasons)
  router.patch('/admin/catalog', controller.patchAdminCatalog)
  router.post('/admin/words', controller.postAdminWords)
  router.post('/admin/chat-filter', controller.postAdminChatFilter)
}
