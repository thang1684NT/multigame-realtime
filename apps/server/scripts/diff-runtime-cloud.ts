import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadEnvironment } from '../src/config/env.config.js'

loadEnvironment()
const target = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL!)
if (!/(^|\.)supabase\.(com|co)$/.test(target.hostname)) throw new Error('Expected configured Supabase target.')
try {
  const require = createRequire(import.meta.url)
  const output = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-url', target.toString(), '--to-schema-datamodel', 'prisma/schema.prisma', '--script'], { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  writeFileSync(fileURLToPath(new URL('../../../.cache/supabase-schema-diff.sql', import.meta.url)), output)
  console.log(output)
} catch { console.error('Supabase schema diff failed; credentials redacted.'); process.exitCode = 1 }
