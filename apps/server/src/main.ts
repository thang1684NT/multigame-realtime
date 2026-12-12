import { prisma } from './config/database.config.js'
import { connectRedis, registerPresence } from './config/redis.config.js'
import { bootstrapAdmin } from './modules/admin/services/admin-bootstrap.service.js'
import { seedCosmetics } from './modules/cosmetics/cosmetics.seed.js'
import { installPlatform } from './realtime/socket.registry.js'
import { createRealtimeServer } from './realtime/socket.server.js'

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT phải là số nguyên từ 1 đến 65535.')
}

await prisma.$connect()
await bootstrapAdmin(prisma)
await seedCosmetics(prisma)
const { httpServer, io, store } = createRealtimeServer(prisma)
const redis = process.env.LOCAL_TEST_DATABASE ? null : await connectRedis()
if (redis) registerPresence(io, redis)
const runtimeNamespace = process.env.RUNTIME_NAMESPACE?.trim() || 'main'
if (!/^[a-z0-9_-]{1,64}$/.test(runtimeNamespace)) throw new Error('RUNTIME_NAMESPACE không hợp lệ.')
const platform = await installPlatform(io, store, prisma, redis, runtimeNamespace)

httpServer.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log('API & Socket.IO running at http://127.0.0.1:' + port)
})

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await platform.stop()
  void io.close()
  httpServer.close(() => {
    void prisma.$disconnect()
    if (redis?.isOpen) redis.destroy()
  })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
