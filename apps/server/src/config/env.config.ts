import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

// Supabase's session pooler caps concurrent clients (pool_size: 15). Prisma's
// default pool is num_cpus * 2 + 1, which easily exceeds that cap when the shop
// fires catalog, inventory, appearance and notification queries at once, so
// requests randomly fail with EMAXCONNSESSION. Keep a small, explicit pool.
const MAX_POOL_CONNECTIONS = '5'

function capPoolSize(url: URL, poolSize: string): string {
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', poolSize)
  if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '20')
  return url.toString()
}

export function databaseUrl(env: NodeJS.ProcessEnv): string {
  if (env.DATABASE_URL) {
    try {
      const url = new URL(env.DATABASE_URL)
      return /^postgres(ql)?:$/.test(url.protocol) ? capPoolSize(url, MAX_POOL_CONNECTIONS) : env.DATABASE_URL
    } catch {
      return env.DATABASE_URL
    }
  }
  if (!env.DATABASE_PASSWORD) throw new Error('Thiếu DATABASE_PASSWORD trong server/.env.')
  const url = new URL(
    `postgresql://${env.DATABASE_HOST ?? 'localhost'}:${env.DATABASE_PORT ?? '5432'}/${env.DATABASE_NAME ?? 'postgres'}`
  )
  url.username = env.DATABASE_USER ?? 'postgres'
  url.password = env.DATABASE_PASSWORD
  url.searchParams.set('sslmode', 'require')
  url.searchParams.set('schema', env.DATABASE_SCHEMA ?? 'multigame')
  url.searchParams.set('connect_timeout', '10')
  return capPoolSize(url, MAX_POOL_CONNECTIONS)
}

export function loadEnvironment() {
  const testing = Boolean(process.env.VITEST || process.env.LOCAL_TEST_DATABASE)
  const localUrl =
    process.env.LOCAL_TEST_DATABASE && process.env.DATABASE_URL?.startsWith('file:')
      ? process.env.DATABASE_URL
      : undefined
  dotenv.config({
    path: fileURLToPath(new URL(testing ? '../../.env.test' : '../../.env', import.meta.url)),
    override: testing
  })
  if (localUrl) process.env.DATABASE_URL = localUrl
  process.env.DATABASE_URL = databaseUrl(process.env)
}
