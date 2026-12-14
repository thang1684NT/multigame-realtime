import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
const args = process.argv.slice(2)
// The main journeys create five accounts from localhost. Run the additional
// social journeys on a fresh API with a separate database and registration quota.
const env = { ...process.env, LOCAL_TEST_DATABASE: '1', E2E_GROUP: '' }
function selectedGroups() {
  if (!args.length) return ['platform', 'engagement']
  // Let Playwright resolve file patterns, line numbers and grep options before splitting.
  const list = spawnSync(process.execPath, [cli, 'test', ...args, '--list', '--reporter=json'], {
    encoding: 'utf8', env
  })
  if (list.error) throw list.error
  if (list.status !== 0) {
    process.stderr.write(list.stderr || list.stdout)
    process.exit(list.status ?? 1)
  }
  const { suites } = JSON.parse(list.stdout)
  return new Set(suites.map(({ file }) => file === 'engagement.spec.ts' ? 'engagement' : 'platform'))
}
for (const group of selectedGroups()) {
  const name = `e2e-${group}-${randomUUID()}.db`
  try {
    const result = spawnSync(process.execPath, [cli, 'test', ...args], {
      stdio: 'inherit',
      env: { ...env, E2E_GROUP: group, E2E_DATABASE_NAME: name }
    })
    if (result.error) throw result.error
    if (result.status !== 0) process.exitCode = result.status ?? 1
  } finally {
    for (const suffix of ['', '-journal', '-shm', '-wal']) {
      rmSync(new URL(`../apps/server/prisma/testing/${name}${suffix}`, import.meta.url), { force: true })
    }
  }
}
