import { describe, expect, it } from 'vitest'
import { Prisma } from '@prisma/client'
import { databaseUrl, directDatabaseUrl } from '../../config/env.config.js'
import { errorSummary } from '../../app.js'

const base = { DATABASE_HOST: 'pooler.example.test', DATABASE_USER: 'tester', DATABASE_PASSWORD: 'secret' }
const limit = (url: string) => new URL(url).searchParams.get('connection_limit')

describe('databaseUrl connection limit', () => {
  it('caps Prisma connections at 4 by default so the Supabase session pooler is not exhausted', () => {
    expect(limit(databaseUrl(base))).toBe('4')
  })

  it('honours a positive DATABASE_CONNECTION_LIMIT', () => {
    expect(limit(databaseUrl({ ...base, DATABASE_CONNECTION_LIMIT: '6' }))).toBe('6')
  })

  it.each(['0', '-3', '2.5', 'abc', ''])('falls back to 4 for invalid value %j', value => {
    expect(limit(databaseUrl({ ...base, DATABASE_CONNECTION_LIMIT: value }))).toBe('4')
  })

  it('adds the limit to an explicit PostgreSQL DATABASE_URL but keeps an existing one', () => {
    expect(limit(databaseUrl({ DATABASE_URL: 'postgresql://u:p@h:5432/db?schema=x' }))).toBe('4')
    expect(limit(databaseUrl({ DATABASE_URL: 'postgres://u:p@h/db?connection_limit=3' }))).toBe('3')
  })

  it('leaves SQLite file URLs untouched', () => {
    expect(databaseUrl({ DATABASE_URL: 'file:./local.db', DATABASE_CONNECTION_LIMIT: '4' })).toBe('file:./local.db')
  })
})

describe('errorSummary', () => {
  it('reports the Prisma code without the message', () => {
    const error = new Prisma.PrismaClientKnownRequestError('host db.secret.example failed', {
      code: 'P2024',
      clientVersion: 'test'
    })
    expect(errorSummary(error)).toBe('PrismaClientKnownRequestError (P2024)')
  })

  it('reports only the class name for other errors', () => {
    expect(errorSummary(new TypeError('password=hunter2'))).toBe('TypeError')
  })
})

describe('Supabase transaction pooler', () => {
  const pooled = { ...base, DATABASE_PORT: '6543' }
  it('adds pgbouncer=true on port 6543 or when DATABASE_PGBOUNCER=1, never on the session port', () => {
    expect(new URL(databaseUrl(pooled)).searchParams.get('pgbouncer')).toBe('true')
    expect(new URL(databaseUrl({ ...base, DATABASE_PGBOUNCER: '1' })).searchParams.get('pgbouncer')).toBe('true')
    expect(new URL(databaseUrl(base)).searchParams.has('pgbouncer')).toBe(false)
    expect(new URL(databaseUrl({ DATABASE_URL: 'postgresql://u:p@h.example.test:6543/db' })).searchParams.get('pgbouncer')).toBe('true')
  })

  it('derives a session-port URL without pgbouncer for migrations', () => {
    const direct = new URL(directDatabaseUrl(pooled, databaseUrl(pooled)))
    expect(direct.port).toBe('5432')
    expect(direct.searchParams.has('pgbouncer')).toBe(false)
    expect(direct.searchParams.get('schema')).toBe('multigame')
    expect(direct.searchParams.get('connection_limit')).toBe('1')
  })

  it('prefers DIRECT_URL, and leaves session-mode and SQLite URLs untouched', () => {
    expect(directDatabaseUrl({ DIRECT_URL: 'postgresql://d.example.test/db' }, databaseUrl(pooled))).toBe('postgresql://d.example.test/db')
    expect(directDatabaseUrl(base, databaseUrl(base))).toBe(databaseUrl(base))
    expect(directDatabaseUrl({}, 'file:./test.db')).toBe('file:./test.db')
  })
})