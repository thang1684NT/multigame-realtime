import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { loadEnvironment } from '../src/config/env.config.js'

const require = createRequire(import.meta.url)
loadEnvironment()
const operation = process.argv[2] ?? 'deploy'
const commands: Record<string, string[]> = {
  generate: ['generate'],
  deploy: ['migrate', 'deploy'],
  dev: ['migrate', 'dev', '--name', process.argv[3] ?? 'update_schema'],
  status: ['migrate', 'status'],
  validate: ['validate'],
  'resolve-rolled-back': ['migrate', 'resolve', '--rolled-back', process.argv[3] ?? ''],
}
if (!commands[operation]) throw new Error('Database command không hợp lệ.')
try {
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...commands[operation], '--schema', 'prisma/schema.prisma'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, DATABASE_URL: process.env.DIRECT_URL || process.env.DATABASE_URL },
    stdio: 'inherit',
  })
} catch { process.exitCode = 1 }
