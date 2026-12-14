import { runtimeKey, sharedRedis } from './shared-runtime.js'

const WINDOW_MS = 60_000
const memory = new Map<string, number>()
export const adminWriteLimit = () => {
  const configured = Number(process.env.ADMIN_WRITE_LIMIT_PER_MINUTE)
  return Number.isInteger(configured) && configured > 0 ? configured : 30
}

/**
 * Fixed one-minute window per admin account for state-changing admin requests.
 * Redis keeps the count shared between API processes; without Redis (or if it fails) the
 * count is kept in this process, which still bounds a single process.
 */
export async function consumeAdminWrite(accountId: string, now = Date.now()): Promise<boolean> {
  const bucket = String(Math.floor(now / WINDOW_MS)),
    limit = adminWriteLimit()
  const redis = sharedRedis()
  if (redis) {
    try {
      const key = runtimeKey('admin-writes', accountId, bucket)
      const count = await redis.incr(key)
      if (count === 1) await redis.expire(key, 70)
      return count <= limit
    } catch {
      // fall back to the in-process window below
    }
  }
  const key = accountId + ':' + bucket
  const count = (memory.get(key) ?? 0) + 1
  memory.set(key, count)
  if (memory.size > 2000)
    for (const k of memory.keys()) if (!k.endsWith(':' + bucket)) memory.delete(k)
  return count <= limit
}
