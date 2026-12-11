import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

export function databaseUrl(env: NodeJS.ProcessEnv): string {
  if (env.DATABASE_URL) return env.DATABASE_URL
  if (!env.DATABASE_PASSWORD) throw new Error('Thiếu DATABASE_PASSWORD trong server/.env.')
  const url = new URL(
    `postgresql://${env.DATABASE_HOST ?? 'localhost'}:${env.DATABASE_PORT ?? '5432'}/${env.DATABASE_NAME ?? 'postgres'}`
  )
  url.username = env.DATABASE_USER ?? 'postgres'
  url.password = env.DATABASE_PASSWORD
  url.searchParams.set('sslmode', 'require')
  url.searchParams.set('schema', env.DATABASE_SCHEMA ?? 'multigame')
  url.searchParams.set('connect_timeout', '10')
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
