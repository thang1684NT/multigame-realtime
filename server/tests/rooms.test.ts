import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app.js'

const require = createRequire(import.meta.url)

test('US-01 persists valid rooms and rejects invalid or missing resources', async () => {
  const prismaDir = fileURLToPath(new URL('../prisma/', import.meta.url))
  const directory = await mkdtemp(join(prismaDir, '.lab02-test-'))
  const url = 'file:./' + basename(directory) + '/test.db'
  const prisma = new PrismaClient({ datasourceUrl: url })
  try {
    await prisma.$connect()
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    })
    const server = createApp(prisma).listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      assert.ok(address && typeof address !== 'string')
      const rooms = 'http://127.0.0.1:' + address.port + '/api/rooms'
      const valid = { name: '  Hội bạn  ', game: 'CARO', visibility: 'PUBLIC' }

      function send(method: string, endpoint: string, input: unknown) {
        return fetch(endpoint, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        })
      }

      assert.deepEqual(await (await fetch(rooms)).json(), [])
      for (const payload of [null, { ...valid, name: '   ' }, { ...valid, name: 'a'.repeat(81) }, { ...valid, game: 'CHESS' }, { ...valid, visibility: 'HIDDEN' }]) {
        const invalid = await send('POST', rooms, payload)
        assert.equal(invalid.status, 400)
        assert.equal(typeof (await invalid.json()).error, 'string')
      }
      const malformed = await fetch(rooms, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"name":',
      })
      assert.equal(malformed.status, 400)
      assert.equal(typeof (await malformed.json()).error, 'string')
      assert.deepEqual(await (await fetch(rooms)).json(), [])

      const created = await send('POST', rooms, valid)
      assert.equal(created.status, 201)
      const room = await created.json()
      assert.equal(room.name, 'Hội bạn')
      const detailUrl = rooms + '/' + room.id
      const detail = await fetch(detailUrl)
      assert.equal(detail.status, 200)
      assert.deepEqual(await detail.json(), room)
      assert.deepEqual(await (await fetch(rooms)).json(), [room])

      const rejected = await send('PUT', detailUrl, { ...valid, name: '' })
      assert.equal(rejected.status, 400)
      assert.equal((await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).name, room.name)
      const edited = { name: 'a'.repeat(80), game: 'PICTIONARY', visibility: 'PRIVATE' }
      const updated = await send('PUT', detailUrl, edited)
      assert.equal(updated.status, 200)
      const saved = await updated.json()
      assert.equal(saved.id, room.id)
      for (const [key, value] of Object.entries(edited)) assert.equal(saved[key], value)
      await prisma.$disconnect()
      assert.deepEqual(await (await fetch(rooms)).json(), [saved])

      assert.equal((await fetch(detailUrl, { method: 'DELETE' })).status, 204)
      assert.equal(await prisma.room.count(), 0)
      const missing = await fetch(detailUrl)
      assert.equal(missing.status, 404)
      assert.equal(typeof (await missing.json()).error, 'string')
      assert.equal((await send('PUT', detailUrl, edited)).status, 404)
      assert.equal((await fetch(detailUrl, { method: 'DELETE' })).status, 404)
    } finally {
      await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()) })
    }
  } finally {
    await prisma.$disconnect()
    await rm(directory, { recursive: true, force: true })
  }
})
