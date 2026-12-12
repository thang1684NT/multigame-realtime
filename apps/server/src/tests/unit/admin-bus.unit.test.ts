import { describe, expect, it, vi } from 'vitest'
import { AdminBus, type AdminCommand } from '../../infrastructure/messaging/admin.bus.js'
import { configureSharedRuntime } from '../../infrastructure/cache/shared-runtime.js'
import type { RedisConnection } from '../../infrastructure/cache/redis.client.js'

const accountId = '11111111-1111-4111-8111-111111111111'

/** Minimal stand-in for node-redis: one publisher plus a duplicated subscriber on the same channel. */
function fakeRedis(failPublish = false, options: { receivers?: number; failConnect?: boolean } = {}) {
  const listeners = new Map<string, (raw: string) => void>()
  const subscriber = {
    isOpen: true,
    isReady: true,
    on: vi.fn(),
    connect: vi.fn(async () => {
      if (options.failConnect) throw new Error('connect refused')
    }),
    subscribe: vi.fn(async (channel: string, cb: (raw: string) => void) => void listeners.set(channel, cb)),
    unsubscribe: vi.fn(async () => undefined),
    quit: vi.fn(async () => undefined),
    destroy: vi.fn()
  }
  const publisher = {
    duplicate: () => subscriber,
    publish: vi.fn(async (channel: string, raw: string) => {
      if (failPublish) throw new Error('redis down')
      if (options.receivers === 0) return 0
      listeners.get(channel)?.(raw)
      return options.receivers ?? 1
    })
  }
  return { redis: publisher as unknown as RedisConnection, subscriber, publisher, listeners }
}

describe('admin bus', () => {
  it('delivers commands in-process when Redis is not configured', async () => {
    const bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    await bus.connect(null)
    expect(bus.distributed).toBe(false)
    await bus.publish({ type: 'revoke', accountId })
    expect(seen).toEqual([{ type: 'revoke', accountId }])
  })

  it('publishes on the namespaced channel and handles what the subscriber receives', async () => {
    configureSharedRuntime(null, 'qa-ns')
    const { redis, publisher, subscriber } = fakeRedis(),
      bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    await bus.connect(redis)
    expect(bus.distributed).toBe(true)
    expect(subscriber.subscribe).toHaveBeenCalledWith('multigame:qa-ns:admin-commands', expect.any(Function))
    await bus.publish({ type: 'room:close', code: 'ABCDEF', reason: 'Bảo trì' })
    expect(publisher.publish).toHaveBeenCalledWith(
      'multigame:qa-ns:admin-commands',
      JSON.stringify({ type: 'room:close', code: 'ABCDEF', reason: 'Bảo trì' })
    )
    await vi.waitFor(() => expect(seen).toHaveLength(1))
    await bus.disconnect()
    expect(subscriber.quit).toHaveBeenCalled()
    configureSharedRuntime(null, 'main')
  })

  it('falls back to local delivery when publishing fails', async () => {
    const { redis } = fakeRedis(true),
      bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await bus.connect(redis)
    await bus.publish({ type: 'revoke', accountId })
    expect(seen).toEqual([{ type: 'revoke', accountId }])
    expect(log.mock.calls.flat().join(' ')).not.toContain('redis down')
    log.mockRestore()
    await bus.disconnect()
  })

  it('applies locally when no subscriber received the command (own subscriber reconnecting)', async () => {
    const { redis } = fakeRedis(false, { receivers: 0 }),
      bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    await bus.connect(redis)
    await bus.publish({ type: 'revoke', accountId })
    expect(seen).toEqual([{ type: 'revoke', accountId }])
    await bus.disconnect()
  })

  it('also applies locally while its own subscriber is not ready, even if other processes received it', async () => {
    const { redis, subscriber } = fakeRedis(false, { receivers: 2 }),
      bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    await bus.connect(redis)
    subscriber.isReady = false
    await bus.publish({ type: 'room:close', code: 'ABCDEF', reason: 'Bảo trì' })
    expect(seen.length).toBeGreaterThanOrEqual(1)
    await bus.disconnect()
  })

  it('keeps the server usable with local delivery when the subscriber cannot connect', async () => {
    const { redis } = fakeRedis(false, { failConnect: true }),
      bus = new AdminBus(),
      seen: AdminCommand[] = []
    bus.on((c) => void seen.push(c))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(bus.connect(redis)).resolves.toBeUndefined()
    expect(bus.distributed).toBe(false)
    await bus.publish({ type: 'revoke', accountId })
    expect(seen).toHaveLength(1)
    expect(log.mock.calls.flat().join(' ')).not.toContain('connect refused')
    log.mockRestore()
  })

  it('drops malformed or invalid payloads from Redis without calling handlers', async () => {
    const bus = new AdminBus(),
      handler = vi.fn()
    bus.on(handler)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await bus.receive('not json')
    await bus.receive(JSON.stringify({ type: 'revoke', accountId: 'not-a-uuid' }))
    await bus.receive(JSON.stringify({ type: 'room:close', code: 'ABCDEF', reason: 'ok reason', extra: true }))
    await bus.receive(JSON.stringify({ type: 'shell', command: 'rm -rf /' }))
    expect(handler).not.toHaveBeenCalled()
    await bus.receive(JSON.stringify({ type: 'room:kick', code: 'ABCDEF', accountId, reason: 'Spam chat' }))
    expect(handler).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('rejects invalid commands at publish time and keeps other handlers running when one throws', async () => {
    const bus = new AdminBus(),
      good = vi.fn()
    bus.on(() => {
      throw new Error('handler exploded')
    })
    bus.on(good)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(bus.publish({ type: 'revoke', accountId: 'nope' } as AdminCommand)).rejects.toThrow()
    await bus.publish({ type: 'revoke', accountId })
    expect(good).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })
})
