import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const dir = fileURLToPath(new URL('../prisma/testing/', import.meta.url))
mkdirSync(dir, { recursive: true })
const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8')
  .replace('provider = "postgresql"', 'provider = "sqlite"')
  .replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "../test-client"')
  .replace(/Json(\s+)@default\("(\{\}|\[\])"\)/g, (_match, space, value) => `Json${space}@default(dbgenerated("'${value}'"))`)
const needsGeneration = !existsSync(dir + '/schema.prisma') || readFileSync(dir + '/schema.prisma', 'utf8') !== schema || !existsSync(new URL('../prisma/test-client/index.js', import.meta.url))
writeFileSync(dir + '/schema.prisma', schema)
const env = { ...process.env, DATABASE_URL: process.env.LOCAL_TEST_DATABASE && process.env.DATABASE_URL?.startsWith('file:') ? process.env.DATABASE_URL : 'file:./test.db', REDIS_URL: '' }
const cli = (args: string[]) => execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args, '--schema', 'prisma/testing/schema.prisma'], { cwd: root, env, stdio: 'pipe' })
if (needsGeneration) cli(['generate'])
const { PrismaClient } = await import(new URL('../prisma/test-client/index.js', import.meta.url).href)
const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL })
try { await prisma.$connect() } finally { await prisma.$disconnect() }
cli(['db', 'push', '--skip-generate'])
console.log('Isolated SQLite test database ready; Supabase is never used by this command.')
