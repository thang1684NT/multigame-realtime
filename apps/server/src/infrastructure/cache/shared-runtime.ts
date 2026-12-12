import { randomUUID } from 'node:crypto'
import type { RedisConnection } from './redis.client.js'

/**
 * Process-wide handles for state shared between API processes (Redis + runtime namespace).
 * Unset in tests and LOCAL mode, where every consumer falls back to in-process behaviour.
 */
let redis: RedisConnection | null = null
let namespace = 'main'
export const instanceId = randomUUID()

export function configureSharedRuntime(connection: RedisConnection | null, runtimeNamespace = 'main') {
  redis = connection
  namespace = runtimeNamespace
}
export const sharedRedis = () => redis
export const runtimeKey = (...parts: string[]) => ['multigame', namespace, ...parts].join(':')
