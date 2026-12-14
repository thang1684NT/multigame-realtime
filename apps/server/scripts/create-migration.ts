import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { loadEnvironment } from '../src/config/env.config.js'
loadEnvironment()
const input = process.argv[2]
if (!input || !/^[a-z0-9_]{1,80}$/.test(input))
  throw new Error('Supply a lowercase migration name.')
const name = /^[0-9]{14}_/.test(input)
  ? input
  : new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '_' + input
const serverDirectory = fileURLToPath(new URL('../', import.meta.url))
const directory = join(serverDirectory, 'prisma', 'migrations', name)
if (existsSync(directory))
  throw new Error('Migration already exists; never overwrite applied migrations.')
try {
  const sql = execFileSync(
    process.execPath,
    [
      createRequire(import.meta.url).resolve('prisma/build/index.js'),
      'migrate',
      'diff',
      '--from-schema-datasource',
      'prisma/schema.prisma',
      '--to-schema-datamodel',
      'prisma/schema.prisma',
      '--script',
    ],
    {
      cwd: serverDirectory,
      // Introspection must not go through the transaction pooler.
      env: { ...process.env, DATABASE_URL: process.env.DIRECT_URL || process.env.DATABASE_URL },
      encoding: 'utf8',
      stdio: 'pipe'
    }
  )
  mkdirSync(directory, { recursive: true })
  writeFileSync(`${directory}/migration.sql`, sql)
  console.log('Code First migration generated:', name)
} catch {
  console.error('Cannot generate migration; credentials redacted.')
  process.exitCode = 1
}
