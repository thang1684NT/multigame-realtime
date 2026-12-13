import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { loadEnvironment } from '../src/config/env.config.js'

loadEnvironment()
const target = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL!)
if (!['postgresql:', 'postgres:'].includes(target.protocol) || !/(^|\.)supabase\.(com|co)$/.test(target.hostname))
  throw new Error('Expected configured Supabase PostgreSQL target.')
const prisma = new PrismaClient({ datasourceUrl: target.toString(), log: [] })
try {
  const schemas = await prisma.$queryRawUnsafe<Array<{ schema: string }>>('SELECT current_schema() AS schema')
  const rows = await prisma.$queryRawUnsafe<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>('SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at')
  const directory = fileURLToPath(new URL('../prisma/migrations/', import.meta.url))
  const migrations = readdirSync(directory, { withFileTypes: true }).filter(item => item.isDirectory()).map(item => {
    const source = readFileSync(directory + item.name + '/migration.sql', 'utf8')
    const checksum = createHash('sha256').update(source).digest('hex')
    const eolChecksums = [source.replace(/\r\n/g, '\n'), source.replace(/\r?\n/g, '\r\n')].map(text => createHash('sha256').update(text).digest('hex'))
    const applied = rows.find(row => row.migration_name === item.name && row.finished_at && !row.rolled_back_at)
    return { name: item.name, status: applied ? applied.checksum === checksum ? 'applied' : eolChecksums.includes(applied.checksum) ? 'applied-eol-difference' : 'CHECKSUM_MISMATCH' : 'pending' }
  })
  const failed = rows.filter(row => !row.finished_at && !row.rolled_back_at).map(row => row.migration_name)
  const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('RoomEvent', 'RoomCheckpoint', 'TopupOrder', 'SkinBundle') ORDER BY table_name")
  console.log(JSON.stringify({ target: 'configured Supabase', schema: schemas[0]?.schema, connection: target.port === '5432' ? 'session/direct 5432' : 'other', migrations, failed, runtimeTables: tables.map(row => row.table_name) }, null, 2))
  if (failed.length || migrations.some(row => row.status === 'CHECKSUM_MISMATCH')) process.exitCode = 1
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  const reason = message.includes("Can't reach database") ? 'network-unreachable' : message.includes('Authentication') ? 'authentication' : message.includes('does not exist') ? 'missing-migration-history' : error instanceof Error ? error.name : 'unknown'
  console.error('Supabase verification failed; credentials redacted.', { reason, code: error && typeof error === 'object' && 'code' in error ? String(error.code) : null })
  process.exitCode = 1
} finally { await prisma.$disconnect() }
