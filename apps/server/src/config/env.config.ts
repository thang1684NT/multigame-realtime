import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

const DEFAULT_CONNECTION_LIMIT = 4

/** Prisma defaults to cpus*2+1 connections; Supabase's session pooler allows 15 in total, shared by every server on the same DB. */
export function connectionLimit(env: NodeJS.ProcessEnv): number {
  const value = Number(env.DATABASE_CONNECTION_LIMIT)
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_CONNECTION_LIMIT
}

function withConnectionLimit(raw: string, env: NodeJS.ProcessEnv): string {
  if (!/^postgres(ql)?:\/\//i.test(raw)) return raw
  const url = new URL(raw)
  if (!url.searchParams.has('connection_limit'))
    url.searchParams.set('connection_limit', String(connectionLimit(env)))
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
}
