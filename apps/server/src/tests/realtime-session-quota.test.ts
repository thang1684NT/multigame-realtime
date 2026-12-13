import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '../config/database.config.js'
import { Accounts, accountEvents, hashToken } from '../modules/auth/services/auth.service.js'
import { SessionCache, sessionCacheFor, type CachedSession } from '../modules/auth/services/session-cache.js'
import { AdminBus } from '../infrastructure/messaging/admin.bus.js'
import { installPacketMiddleware } from '../realtime/handlers/packet.middleware.js'
import { accountPacketLimiter, LOCAL_PACKET_QUOTAS, REDIS_PACKET_QUOTAS } from '../realtime/packet-quotas.js'
import { createApp } from '../app.js'

afterEach(() => vi.useRealTimers())
afterAll(async () => { await prisma.$disconnect() })
const record = (accountId = 'account-a') => ({ accountId, expiresAt: new Date(Date.now() + 60_000), account: { id: accountId, role: 'PLAYER' } } as CachedSession)

describe('session cache correctness', () => {
  it('coalesces loads, clones rights, expires TTL and bounds cache size', async () => {
    vi.useFakeTimers()
    const cache = new SessionCache(5000, 2), load = vi.fn(async () => record())
    const [a, b] = await Promise.all([cache.get('a', load), cache.get('a', load)])
    expect(load).toHaveBeenCalledTimes(1)
    a!.account.role = 'ADMIN'
    expect(b!.account.role).toBe('PLAYER')
    expect((await cache.get('a', load))!.account.role).toBe('PLAYER')
    await vi.advanceTimersByTimeAsync(5001)
    await cache.get('a', load)
    expect(load).toHaveBeenCalledTimes(2)
    await cache.get('b', load); await cache.get('c', load)
    expect(cache.size).toBe(2)
  })
  it('does not resurrect pending sessions after revoke or bus invalidation', async () => {
    const cache = new SessionCache()
    let resolve!: (value: CachedSession) => void
    const pending = cache.get('a', () => new Promise<CachedSession>(yes => { resolve = yes }))
    cache.invalidate({ accountId: 'account-a' })
    resolve(record())
    expect(await pending).toBeNull()
    expect(cache.size).toBe(0)
  })
  it('supersedes an older lookup when reconnect forces fresh rights', async () => {
    const cache = new SessionCache()
    let resolve!: (value: CachedSession) => void
    const older = cache.get('a', () => new Promise<CachedSession>(yes => { resolve = yes }))
    const updated = record(); updated.account.role = 'MODERATOR'
    expect((await cache.get('a', async () => updated, true))!.account.role).toBe('MODERATOR')
    resolve(record())
    expect(await older).toBeNull()
    expect((await cache.get('a', async () => record()))!.account.role).toBe('MODERATOR')
  })
  it('shares simultaneous fresh checks without rejecting valid sessions', async () => {
    const cache = new SessionCache()
    let resolve!: (value: CachedSession) => void
    const load = vi.fn(() => new Promise<CachedSession>(yes => { resolve = yes }))
    const checks = Array.from({ length: 4 }, () => cache.get('a', load, true))
    expect(load).toHaveBeenCalledTimes(1)
    resolve(record())
    expect((await Promise.all(checks)).every(value => value?.accountId === 'account-a')).toBe(true)
  })
  it('serves parallel authenticated bootstrap endpoints after issuing a guest cookie', async () => {
    const app = createApp(prisma)
    const guest = await request(app).post('/api/auth/guest').send({})
    expect(guest.status).toBe(200)
    const cookie = guest.headers['set-cookie'][0].split(';')[0]
    try {
      for (let round = 0; round < 3; round++) {
        const replies = await Promise.all(['/api/me', '/api/parties/mine', '/api/notifications'].map(path => request(app).get(path).set('Cookie', cookie)))
        expect(replies.map(reply => reply.status)).toEqual([200, 200, 200])
      }
    } finally {
      await prisma.session.deleteMany({ where: { accountId: guest.body.id } })
      await prisma.account.delete({ where: { id: guest.body.id } })
    }
  })
  it('times out store errors and releases the pending slot', async () => {
    vi.useFakeTimers()
    const cache = new SessionCache(5000, 2, 20)
    const pending = cache.get('a', () => new Promise(() => {}))
    const assertion = expect(pending).rejects.toThrow('Session store unavailable')
    await vi.advanceTimersByTimeAsync(21)
    await assertion
    expect(cache.inFlight).toBe(0)
  })
  it('invalidates all Accounts instances immediately through existing revoke bus', async () => {
    const owner = {} as PrismaClient, cache = sessionCacheFor(owner)
    await cache.get('token', async () => record())
    await new AdminBus().publish({ type: 'revoke', accountId: '00000000-0000-4000-8000-000000000001' })
    // Targeted revoke only removes matching account; bus gaps clear all entries.
    expect(cache.size).toBe(1)
    accountEvents.emit('revoked', { accountId: 'account-a' })
    expect(cache.size).toBe(0)
    await cache.get('token', async () => record())
    accountEvents.emit('session-cache:clear')
    expect(cache.size).toBe(0)
  })
  it('clears cached rights when Redis pubsub reconnects or errors', async () => {
    const owner = {} as PrismaClient, cache = sessionCacheFor(owner), listeners = new Map<string, () => void>()
    const subscriber = { on: (event: string, fn: () => void) => { listeners.set(event, fn) }, connect: async () => {}, subscribe: async () => {}, isOpen: false }
    const bus = new AdminBus()
    await bus.connect({ duplicate: () => subscriber } as unknown as Parameters<AdminBus['connect']>[0])
    await cache.get('token', async () => record())
    listeners.get('reconnecting')!(); expect(cache.size).toBe(0)
    await cache.get('token', async () => record())
    listeners.get('ready')!(); expect(cache.size).toBe(0)
    await bus.disconnect()
  })
  it('fresh handshake reads current role, logout invalidates cached session against SQLite', async () => {
    const account = await prisma.account.create({ data: { displayName: 'RT03 test' } })
    const token = 'a'.repeat(32) + randomUUID().replaceAll('-', '')
    await prisma.session.create({ data: { accountId: account.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60_000) } })
    try {
      const accounts = new Accounts(prisma)
      expect((await accounts.session(token, { cached: true }))!.account.role).toBe('PLAYER')
      await prisma.account.update({ where: { id: account.id }, data: { role: 'MODERATOR' } })
      expect((await new Accounts(prisma).session(token, { cached: true }))!.account.role).toBe('PLAYER')
      expect((await new Accounts(prisma).session(token))!.account.role).toBe('MODERATOR')
      await accounts.logout({ headers: { cookie: 'multigame_session=' + token } }, { clearCookie: () => {} } as Parameters<Accounts['logout']>[1])
      expect(await accounts.session(token, { cached: true })).toBeNull()
    } finally { await prisma.session.deleteMany({ where: { accountId: account.id } }); await prisma.account.delete({ where: { id: account.id } }) }
  })
})

describe('account packet quotas', () => {
  function middleware(event: string, accountId: string, redis: unknown = null) {
    let run!: (packet: unknown[], next: (error?: Error) => void) => Promise<void>
    const socket = { id: randomUUID(), data: { token: 'token', session: { accountId, account: { role: 'PLAYER' } } }, use: (value: typeof run) => { run = value }, disconnect: vi.fn() }
    const accounts = { session: vi.fn(async () => socket.data.session) }
    const context = { socket, session: socket.data.session, store: { member: () => null }, prisma: {}, invites: {}, accounts, redis, actionCache: new Map(), enabledGames: () => ['CARO'] }
    installPacketMiddleware(context as unknown as Parameters<typeof installPacketMiddleware>[0])
    const next = vi.fn(), ack = vi.fn()
    return { run: () => run([event, {}, ack], next), next, ack }
  }
  it('uses no Redis for move/draw and quotas survive switching sockets', async () => {
    const accountId = randomUUID(), evalRedis = vi.fn()
    for (let i = 0; i < 20; i++) {
      const first = middleware('chess:move', accountId, { eval: evalRedis })
      await first.run(); expect(first.next).toHaveBeenCalledOnce()
    }
    const reconnected = middleware('chess:move', accountId, { eval: evalRedis })
    await reconnected.run()
    expect(reconnected.next).not.toHaveBeenCalled()
    expect(reconnected.ack).toHaveBeenCalledWith(expect.objectContaining({ code: 'RATE_LIMITED' }))
    const drawing = middleware('draw:stroke', accountId, { eval: evalRedis })
    await drawing.run(); expect(drawing.next).toHaveBeenCalledOnce()
    expect(evalRedis).not.toHaveBeenCalled()
    accountPacketLimiter.clearSocket(accountId)
    expect(LOCAL_PACKET_QUOTAS['chess:move']).toBeDefined()
    expect(REDIS_PACKET_QUOTAS['chess:move']).toBeUndefined()
  })
  it('fails explicit sensitive quotas closed on Redis timeout', async () => {
    vi.useFakeTimers()
    const request = middleware('room:security', randomUUID(), { eval: () => new Promise(() => {}) })
    const pending = request.run()
    await vi.advanceTimersByTimeAsync(751); await pending
    expect(request.next).not.toHaveBeenCalled()
    expect(request.ack).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }))
  })
})
