import { describe, expect, it } from 'vitest'
import { Prisma } from '@prisma/client'
import { databaseUrl } from '../../config/env.config.js'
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
