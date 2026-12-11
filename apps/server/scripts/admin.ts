import { prisma } from '../src/config/database.config.js'
const [username, role = 'ADMIN'] = process.argv.slice(2)
if (!username || !['ADMIN', 'MODERATOR', 'PLAYER'].includes(role)) throw new Error('Usage: npx tsx scripts/admin.ts <username> [ADMIN|MODERATOR|PLAYER]')
try {
  const account = await prisma.account.findUnique({ where: { username: username.toLowerCase() } })
  if (!account || account.isGuest) throw new Error('Đăng ký tài khoản trước khi cấp quyền.')
  await prisma.account.update({ where: { id: account.id }, data: { role } })
  await prisma.auditLog.create({ data: { actorId: 'local-cli', action: 'ROLE_CHANGE', targetId: account.id, details: { role } } })
  console.log('Updated role:', role)
} finally { await prisma.$disconnect() }
