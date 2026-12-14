import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

const DEFAULT_CONNECTION_LIMIT = 4
const DEFAULT_POOL_TIMEOUT = '20'

/** Prisma defaults to cpus*2+1 connections; Supabase's session pooler allows 15 in total, shared by every server on the same DB. */
export function connectionLimit(env: NodeJS.ProcessEnv): number {
  const value = Number(env.DATABASE_CONNECTION_LIMIT)
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_CONNECTION_LIMIT
}

/** Supabase transaction pooler (port 6543, or DATABASE_PGBOUNCER=1) needs pgbouncer=true: no prepared statements. */
const TRANSACTION_POOLER_PORT = '6543'
const SESSION_PORT = '5432'
function usesTransactionPooler(url: URL, env: NodeJS.ProcessEnv) {
  return env.DATABASE_PGBOUNCER === '1' || url.port === TRANSACTION_POOLER_PORT
}

function withConnectionLimit(raw: string, env: NodeJS.ProcessEnv): string {
  if (!/^postgres(ql)?:\/\//i.test(raw)) return raw
  try {
    const url = new URL(raw)
    if (!url.searchParams.has('connection_limit'))
      url.searchParams.set('connection_limit', String(connectionLimit(env)))
    if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', DEFAULT_POOL_TIMEOUT)
    if (usesTransactionPooler(url, env) && !url.searchParams.has('pgbouncer')) url.searchParams.set('pgbouncer', 'true')
    return url.toString()
  } catch {
    return raw
  }
}

/**
 * URL for migrate/status/diff. Migrations cannot run through the transaction pooler, so this uses DIRECT_URL when
 * set, otherwise the same pooler host on the session port (5432) without pgbouncer=true. Non-postgres URLs pass through.
 */
export function directDatabaseUrl(env: NodeJS.ProcessEnv, runtimeUrl: string): string {
  if (env.DIRECT_URL) return env.DIRECT_URL
  if (!/^postgres(ql)?:\/\//i.test(runtimeUrl)) return runtimeUrl
  const url = new URL(runtimeUrl)
  if (url.searchParams.get('pgbouncer') !== 'true') return runtimeUrl
  if (url.port === TRANSACTION_POOLER_PORT) url.port = env.DATABASE_DIRECT_PORT ?? SESSION_PORT
  url.searchParams.delete('pgbouncer')
  url.searchParams.set('connection_limit', '1')
  return url.toString()
}

export function databaseUrl(env: NodeJS.ProcessEnv): string {
  if (env.DATABASE_URL) return withConnectionLimit(env.DATABASE_URL, env)
  if (!env.DATABASE_PASSWORD) throw new Error('Thiếu DATABASE_PASSWORD trong server/.env.')
  const url = new URL(
    `postgresql://${env.DATABASE_HOST ?? 'localhost'}:${env.DATABASE_PORT ?? '5432'}/${env.DATABASE_NAME ?? 'postgres'}`
  )
  url.username = env.DATABASE_USER ?? 'postgres'
  url.password = env.DATABASE_PASSWORD
  url.searchParams.set('sslmode', 'require')
  url.searchParams.set('schema', env.DATABASE_SCHEMA ?? 'multigame')
  url.searchParams.set('connect_timeout', '10')
  url.searchParams.set('connection_limit', String(connectionLimit(env)))
  if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', DEFAULT_POOL_TIMEOUT)
  if (usesTransactionPooler(url, env)) url.searchParams.set('pgbouncer', 'true')
  return url.toString()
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
  process.env.DIRECT_URL = directDatabaseUrl(process.env, process.env.DATABASE_URL)
}
