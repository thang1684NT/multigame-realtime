import type { RedisConnection } from '../../infrastructure/cache/redis.client.js'
export function registerPresence(io: import('socket.io').Server, redis: RedisConnection) {
  const instance = crypto.randomUUID()
  io.on('connection', (socket) => {
    const key = `multigame:presence:${instance}:${socket.id}`
    const refresh = () => {
      void redis.set(key, 'online', { EX: 90 }).catch(() => {})
    }
    refresh()
    const heartbeat = setInterval(refresh, 30_000)
    heartbeat.unref()
    socket.once('disconnect', () => {
      clearInterval(heartbeat)
      void redis.del(key).catch(() => {})
    })
  })
}

