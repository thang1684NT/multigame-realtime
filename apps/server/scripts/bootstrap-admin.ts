import { prisma } from '../src/config/database.config.js'
import { bootstrapAdmin } from '../src/modules/admin/services/admin-bootstrap.service.js'

try {
  const result = await bootstrapAdmin(prisma)
  if (!result) throw new Error('Cần cấu hình ADMIN_USERNAME và ADMIN_PASSWORD trong apps/server/.env.')
  console.log(`Admin ${result.username}: ${result.status}.`)
} finally {
  await prisma.$disconnect()
}
