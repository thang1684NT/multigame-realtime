import type { Account, PrismaClient, Session } from '@prisma/client'
import { accountEvents } from '../../../infrastructure/messaging/account.events.js'
import { realtimeMetrics } from '../../../infrastructure/observability/realtime.metrics.js'

export type CachedSession = Session & { account: Account }
export const SESSION_CACHE_TTL_MS = 5000
export const SESSION_LOOKUP_TIMEOUT_MS = 1500
const MAX_ENTRIES = 10000

export function withDeadline<T>(work: Promise<T>, timeoutMs: number, message = 'Session store unavailable'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs)
    work.then(value => { clearTimeout(timer); resolve(value) }, error => { clearTimeout(timer); reject(error) })
  })
}

/** Cache is shared by Accounts instances that use the same database client.
 * Values are cloned on reads: packet nickname edits cannot mutate cached rights.
 * Epoch changes fail closed if revoke/bus loss races an in-flight DB read. */
export class SessionCache {
  private entries = new Map<string, { value: CachedSession | null; expiresAt: number }>()
  private pending = new Map<string, { marker: object; fresh: boolean; work: Promise<CachedSession | null> }>()
  private epoch = 0
  private lastPrune = 0
  private activeLoads = 0
  constructor(private readonly ttlMs = SESSION_CACHE_TTL_MS, private readonly maxEntries = MAX_ENTRIES, private readonly timeoutMs = SESSION_LOOKUP_TIMEOUT_MS) {}
  private prune(now: number) {
    if (now - this.lastPrune < 1000 && this.entries.size < this.maxEntries) return
    this.lastPrune = now
    for (const [key, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(key)
  }
  async get(hash: string, load: () => Promise<CachedSession | null>, fresh = false) {
    const now = Date.now()
    this.prune(now)
    const entry = this.entries.get(hash)
    if (!fresh && entry && entry.expiresAt > now) {
      realtimeMetrics.count('session_cache_hit')
      return structuredClone(entry.value)
    }
    // Fresh HTTP/handshake checks may share an already fresh DB lookup. Starting
    // competing fresh reads used to invalidate each other's markers and return
    // false 401 responses during the parallel requests after session:ready. A
    // fresh check still supersedes an older cached-path lookup.
    const pending = this.pending.get(hash)
    if (pending && (!fresh || pending.fresh)) { realtimeMetrics.count('session_cache_hit'); return structuredClone(await pending.work) }
    realtimeMetrics.count('session_cache_miss')
    if (this.activeLoads >= this.maxEntries) throw new Error('Session store busy')
    const generation = this.epoch
    const marker = {}
    this.activeLoads++
    const work = (async () => {
      const value = await realtimeMetrics.measure('session_lookup', {}, () => withDeadline(load(), this.timeoutMs))
      if (generation !== this.epoch || this.pending.get(hash)?.marker !== marker) return null
      if (this.entries.size >= this.maxEntries) this.entries.delete(this.entries.keys().next().value!)
      const expiresAt = Math.min(Date.now() + this.ttlMs, value?.expiresAt.getTime() ?? Infinity)
      this.entries.set(hash, { value: structuredClone(value), expiresAt })
      return value
    })()
    this.pending.set(hash, { marker, fresh, work })
    try { return structuredClone(await work) } finally { this.activeLoads--; if (this.pending.get(hash)?.marker === marker) this.pending.delete(hash) }
  }
  invalidate(input: { tokenHash?: string; accountId?: string } = {}) {
    this.epoch++
    this.pending.clear()
    for (const [hash, entry] of this.entries)
      if ((!input.tokenHash && !input.accountId) || hash === input.tokenHash || entry.value?.accountId === input.accountId) this.entries.delete(hash)
    realtimeMetrics.count('session_cache_invalidated')
  }
  get size() { return this.entries.size }
  get inFlight() { return this.activeLoads }
}

const caches = new WeakMap<PrismaClient, SessionCache>()
// Single process-level listener avoids one EventEmitter listener per HTTP request.
const tracked = new Set<WeakRef<SessionCache>>()
const invalidate = (input: { tokenHash?: string; accountId?: string } = {}) => {
  for (const reference of tracked) {
    const cache = reference.deref()
    if (cache) cache.invalidate(input)
    else tracked.delete(reference)
  }
}
accountEvents.on('revoked', invalidate)
accountEvents.on('session-cache:clear', () => invalidate())
export function sessionCacheFor(prisma: PrismaClient) {
  let cache = caches.get(prisma)
  if (!cache) { cache = new SessionCache(); caches.set(prisma, cache); tracked.add(new WeakRef(cache)) }
  return cache
}
