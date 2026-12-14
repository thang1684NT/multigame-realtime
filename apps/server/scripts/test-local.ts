import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Keep snapshots and background jobs from an earlier run out of this test run.
const name = `vitest-${randomUUID()}.db`
const external = process.env.LOCAL_TEST_DATABASE === '1' && process.env.DATABASE_URL?.startsWith('file:')
process.env.LOCAL_TEST_DATABASE = '1'
if (!external) process.env.DATABASE_URL = `file:./${name}`
process.env.REDIS_URL = ''
try {
  await import('./setup-test-db.js')
  const cli = fileURLToPath(new URL('./vitest.mjs', import.meta.resolve('vitest/package.json')))
  const result = spawnSync(process.execPath, [cli, 'run', ...process.argv.slice(2)], { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  if (!external) {
    for (const suffix of ['', '-journal', '-shm', '-wal']) {
      rmSync(new URL(`../prisma/testing/${name}${suffix}`, import.meta.url), { force: true })
    }
  }
}
