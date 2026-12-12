import type { Account, PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { grantStepUp, hasStepUp, STEP_UP_SECONDS, stepUpEnabled } from '../../../infrastructure/cache/admin-session.js'
import { runtimeKey, sharedRedis } from '../../../infrastructure/cache/shared-runtime.js'
import { PublicError } from '../../../shared/errors/public.error.js'

const MAX_FAILURES = 5
const FAILURE_WINDOW_SECONDS = 600
const failures = new Map<string, { count: number; until: number }>()

/** Counts a wrong password; returns false once the account used up its attempts for the window. */
async function recordFailure(accountId: string, now = Date.now()) {
  const redis = sharedRedis()
  if (redis)
    try {
      const key = runtimeKey('admin-stepup-fail', accountId)
      const count = await redis.incr(key)
      if (count === 1) await redis.expire(key, FAILURE_WINDOW_SECONDS)
      return count
    } catch {
      /* in-process fallback */
    }
  const entry = failures.get(accountId)
  const next = entry && entry.until > now ? { count: entry.count + 1, until: entry.until } : { count: 1, until: now + FAILURE_WINDOW_SECONDS * 1000 }
  failures.set(accountId, next)
  return next.count
}
async function failureCount(accountId: string, now = Date.now()) {
  const redis = sharedRedis()
  if (redis)
    try {
      return Number((await redis.get(runtimeKey('admin-stepup-fail', accountId))) ?? 0)
    } catch {
      /* in-process fallback */
    }
  const entry = failures.get(accountId)
  return entry && entry.until > now ? entry.count : 0
}

async function clearFailures(accountId: string) {
  failures.delete(accountId)
  const redis = sharedRedis()
  if (redis) await redis.del(runtimeKey('admin-stepup-fail', accountId)).catch(() => undefined)
}

/** Throws 403 STEP_UP_REQUIRED unless this session re-entered the password in the last few minutes. */
export async function requireStepUp(actor: { account: Account; sessionId?: string }) {
  if (!stepUpEnabled()) return
  if (actor.sessionId && (await hasStepUp(actor.sessionId))) return
  throw new PublicError(403, 'STEP_UP_REQUIRED', 'Vui lòng nhập lại mật khẩu để xác nhận thao tác này.')
}

/** POST /admin/step-up: verifies the staff member's own password and opens a short confirmation window. */
export async function stepUp(db: PrismaClient, actor: { account: Account; sessionId?: string }, body: unknown) {
  const { password } = z.strictObject({ password: z.string().min(1).max(200) }).parse(body)
  if (!actor.sessionId) throw new PublicError(401, 'UNAUTHENTICATED', 'Phiên đã hết hạn. Vui lòng vào lại.')
  if ((await failureCount(actor.account.id)) >= MAX_FAILURES)
    throw new PublicError(429, 'STEP_UP_LOCKED', 'Nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 10 phút.')
  const account = await db.account.findUnique({ where: { id: actor.account.id }, select: { passwordHash: true } })
  const valid = await bcrypt.compare(password, account?.passwordHash ?? '$2b$12$Z8KHCjhmwqnkCXz8v6nmZ.gszxr0nbD9ffuS9n9hZFBwXDC9pJXUje')
  if (!valid) {
    const count = await recordFailure(actor.account.id)
    await db.auditLog.create({ data: { actorId: actor.account.id, action: 'ADMIN_STEP_UP_FAILED', details: { attempts: count } } })
    throw new PublicError(403, 'STEP_UP_FAILED', 'Mật khẩu không đúng.')
  }
  await grantStepUp(actor.sessionId)
  await clearFailures(actor.account.id)
  return { ok: true, validForSeconds: STEP_UP_SECONDS }
}
