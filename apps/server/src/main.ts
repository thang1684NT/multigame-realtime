import { prisma } from './config/database.config.js'
import { connectRedis, registerPresence } from './config/redis.config.js'
import { bootstrapAdmin } from './modules/admin/services/admin-bootstrap.service.js'
import { seedCosmetics } from './modules/cosmetics/cosmetics.seed.js'
import { PaymentsService } from './modules/payments/payments.service.js'
import { installPlatform } from './realtime/socket.registry.js'
import { createRealtimeServer } from './realtime/socket.server.js'
import { configureSharedRuntime } from './infrastructure/cache/shared-runtime.js'
import { adminBus } from './infrastructure/messaging/admin.bus.js'
import { realtimeMetrics } from './infrastructure/observability/realtime.metrics.js'

const port = Number(process.env.PORT ?? 3100)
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
// Admin commands (revoke, room kick/close) reach every API process of this namespace via Redis.
configureSharedRuntime(redis, runtimeNamespace)
await adminBus.connect(redis)
const platform = await installPlatform(io, store, prisma, redis, runtimeNamespace)
realtimeMetrics.startProcessSampling()

httpServer.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log('API & Socket.IO running at http://127.0.0.1:' + port)
})

// PayOS reconciliation worker: separate from the match tick; webhooks may arrive late,
// so pending/creating orders are re-checked against PayOS about once a minute.
const paymentsService = new PaymentsService(prisma)
const reconcileTimer = setInterval(() => {
  void paymentsService.reconcilePending(20).catch(() => undefined)
}, 60000)
reconcileTimer.unref?.()

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await platform.stop()
  realtimeMetrics.stopProcessSampling()
  await adminBus.disconnect()
  clearInterval(reconcileTimer)
  void io.close()
  httpServer.close(() => {
    void prisma.$disconnect()
    if (redis?.isOpen) redis.destroy()
  })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
