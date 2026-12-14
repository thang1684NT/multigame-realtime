import { createClient } from 'redis'

export async function connectRedis(url = process.env.REDIS_URL) {
  if (!url) throw new Error('Thiếu REDIS_URL trong apps/server/.env.')
  if (!url.startsWith('rediss://')) throw new Error('Redis cloud phải dùng TLS (rediss://).')
  const client = createClient({
    url,
    socket: { connectTimeout: 10_000, reconnectStrategy: false },
    disableOfflineQueue: true
  })
  client.on('error', () => console.error('Redis connection error (credentials redacted).'))
  await client.connect()
  await client.ping()
  return client
}

export type RedisConnection = Awaited<ReturnType<typeof connectRedis>>


