import { runtimeKey, sharedRedis } from './shared-runtime.js'

/**
 * Staff session hardening without schema changes: an idle timeout for admin requests and a short "step-up"
 * window after the admin re-enters their password. State lives in Redis (shared by all API processes) or, without
 * Redis, in this process. Losing the state fails safe: the admin is asked to sign in / confirm again.
 */
export const STEP_UP_SECONDS = 300
export function adminIdleMinutes() {
  const value = Number(process.env.ADMIN_SESSION_IDLE_MINUTES)
  return Number.isInteger(value) && value > 0 ? value : 30
}
export const stepUpEnabled = () => process.env.ADMIN_STEP_UP_REQUIRED !== '0'

const memory = new Map<string, number>()
function memoryGet(key: string, now: number) {
  const expires = memory.get(key)
  if (expires === undefined) return false
  if (expires <= now) {
    memory.delete(key)
    return false
  }
  return true
}
function memorySet(key: string, seconds: number, now: number) {
  memory.set(key, now + seconds * 1000)
  if (memory.size > 5000) for (const [k, v] of memory) if (v <= now) memory.delete(k)
}
async function has(key: string, now: number) {
  const redis = sharedRedis()
  if (redis)
    try {
      return (await redis.exists(key)) === 1
    } catch {
      /* fall through to the in-process copy */
    }
  return memoryGet(key, now)
}
async function put(key: string, seconds: number, now: number) {
  const redis = sharedRedis()
  if (redis)
    try {
      await redis.set(key, '1', { EX: seconds })
      return
    } catch {
      /* fall through to the in-process copy */
    }
  memorySet(key, seconds, now)
}

/**
 * Records admin activity for a session. Returns false when the session has been idle longer than the limit; a
 * session with no activity record counts as active only while it is younger than the limit (fresh sign-in).
 */
export async function touchAdminSession(session: { id: string; createdAt: Date }, now = Date.now()) {
  const seconds = adminIdleMinutes() * 60
  const key = runtimeKey('admin-idle', session.id)
  if (!(await has(key, now)) && now - session.createdAt.getTime() > seconds * 1000) return false
  await put(key, seconds, now)
  return true
}
export const grantStepUp = (sessionId: string, now = Date.now()) =>
  put(runtimeKey('admin-stepup', sessionId), STEP_UP_SECONDS, now)
export const hasStepUp = (sessionId: string, now = Date.now()) => has(runtimeKey('admin-stepup', sessionId), now)
