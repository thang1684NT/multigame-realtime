import { z } from 'zod'
import type { RedisConnection } from '../cache/redis.client.js'
import { runtimeKey, sharedRedis } from '../cache/shared-runtime.js'
import { errorSummary, logger } from '../logger/logger.js'
import { accountEvents } from './account.events.js'

const reason = z.string().trim().min(3).max(300)
const roomCode = z.string().regex(/^[A-Z2-9]{6}$/)
/** Commands an admin action must apply on every API process (sockets and rooms live in process memory). */
export const adminCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('revoke'), accountId: z.string().uuid() }),
  z.strictObject({ type: z.literal('room:kick'), code: roomCode, accountId: z.string().uuid(), reason }),
  z.strictObject({ type: z.literal('room:close'), code: roomCode, reason }),
  // Announcements/maintenance changed: reload config and broadcast now instead of waiting for the tick.
  z.strictObject({ type: z.literal('notices:refresh') })
])
export type AdminCommand = z.infer<typeof adminCommand>
type Handler = (command: AdminCommand) => void | Promise<void>

/**
 * Publishes admin commands to all processes of the same RUNTIME_NAMESPACE through Redis pub/sub.
 * Without Redis (tests, LOCAL mode) or when publishing fails, commands are delivered in-process.
 * Incoming Redis payloads are untrusted and validated before any handler runs.
 */
export class AdminBus {
  private readonly handlers = new Set<Handler>()
  private subscriber: RedisConnection | null = null
  private publisher: RedisConnection | null = null
  private channel = ''

  get distributed() {
    return Boolean(this.subscriber)
  }

  async connect(redis: RedisConnection | null = sharedRedis()) {
    if (!redis || this.subscriber) return
    this.channel = runtimeKey('admin-commands')
    const subscriber = redis.duplicate()
    const clearSessions = () => accountEvents.emit('session-cache:clear')
    subscriber.on('error', () => { clearSessions(); logger.error('Admin bus subscriber error (credentials redacted).') })
    subscriber.on('reconnecting', clearSessions)
    subscriber.on('ready', clearSessions)
    subscriber.on('end', clearSessions)
    try {
      await subscriber.connect()
      await subscriber.subscribe(this.channel, (raw) => void this.receive(raw))
    } catch (error) {
      // Stay in-process only: the server must still start and admin actions still apply locally.
      logger.error('Admin bus could not subscribe, using local delivery: ' + errorSummary(error))
      if (subscriber.isOpen) subscriber.destroy()
      return
    }
    this.publisher = redis
    this.subscriber = subscriber
  }

  async disconnect() {
    accountEvents.emit('session-cache:clear')
    const subscriber = this.subscriber
    this.subscriber = null
    this.publisher = null
    if (subscriber?.isOpen) await subscriber.unsubscribe(this.channel).then(() => subscriber.quit()).catch(() => subscriber.destroy())
  }

  on(handler: Handler) {
    this.handlers.add(handler)
    return () => void this.handlers.delete(handler)
  }

  async publish(command: AdminCommand) {
    const valid = adminCommand.parse(command)
    if (this.publisher && this.subscriber) {
      try {
        const receivers = await this.publisher.publish(this.channel, JSON.stringify(valid))
        // Our own subscriber is one of the receivers when it is connected. If it is reconnecting (or nobody
        // received the message) apply locally too; handlers are idempotent, so a double delivery is harmless.
        if (receivers > 0 && this.subscriber.isReady) return
        await this.deliver(valid)
        return
      } catch (error) {
        logger.error('Admin bus publish failed, applying locally: ' + errorSummary(error))
      }
    }
    await this.deliver(valid)
  }

  /** Exposed for tests: handles one raw pub/sub payload exactly as the subscriber does. */
  async receive(raw: string) {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      logger.error('Admin bus dropped a malformed message.')
      return
    }
    const result = adminCommand.safeParse(parsed)
    if (!result.success) {
      logger.error('Admin bus dropped an invalid command.')
      return
    }
    await this.deliver(result.data)
  }

  private async deliver(command: AdminCommand) {
    if (command.type === 'revoke') accountEvents.emit('revoked', { accountId: command.accountId })
    for (const handler of this.handlers) {
      try {
        await handler(command)
      } catch (error) {
        logger.error(`Admin bus handler failed for ${command.type}: ` + errorSummary(error))
      }
    }
  }
}

export const adminBus = new AdminBus()
