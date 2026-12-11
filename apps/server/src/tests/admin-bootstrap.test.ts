import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { bootstrapAdmin, readAdminConfig } from '../modules/admin/services/admin-bootstrap.service.js'

const usernames: string[] = []
function config() {
  const username = 'env_' + randomUUID().replaceAll('-', '').slice(0, 16)
  usernames.push(username)
  return { ADMIN_USERNAME: username, ADMIN_PASSWORD: 'Test-admin-password-42', ADMIN_DISPLAY_NAME: 'Quản trị viên' }
}
afterEach(async () => {
  const accounts = await prisma.account.findMany({ where: { username: { in: usernames } }, select: { id: true } })
  await prisma.auditLog.deleteMany({ where: { targetId: { in: accounts.map(account => account.id) } } })
  await prisma.account.deleteMany({ where: { username: { in: usernames.splice(0) } } })
})
afterAll(() => prisma.$disconnect())

describe('Admin account from environment', () => {
  it('is disabled without credentials and rejects incomplete or invalid configuration without exposing secrets', async () => {
    expect(await bootstrapAdmin(prisma, {})).toBeNull()
    expect(readAdminConfig({ ADMIN_USERNAME: '', ADMIN_PASSWORD: '', ADMIN_DISPLAY_NAME: 'Admin' })).toBeNull()
    expect(() => readAdminConfig({ ADMIN_USERNAME: 'admin' })).toThrow(/Cấu hình admin/)
    expect(() => readAdminConfig({ ADMIN_PASSWORD: 'some-long-secret-42' })).toThrow(/Cấu hình admin/)
    const env = config()
    for (const password of ['short', 'á'.repeat(37)]) {
      expect(() => readAdminConfig({ ...env, ADMIN_PASSWORD: password })).toThrow(/Cấu hình admin/)
      try { readAdminConfig({ ...env, ADMIN_PASSWORD: password }) } catch (error) {
        expect((error as Error).message).not.toContain(password)
      }
    }
    expect(await prisma.account.count({ where: { username: env.ADMIN_USERNAME } })).toBe(0)
  })

  it('creates a non-guest admin with a hashed password and enables real admin login without an email', async () => {
    const env = config()
    expect(await bootstrapAdmin(prisma, env)).toMatchObject({ username: env.ADMIN_USERNAME, status: 'created' })
    const account = await prisma.account.findUniqueOrThrow({ where: { username: env.ADMIN_USERNAME } })
    expect(account).toMatchObject({ role: 'ADMIN', isGuest: false, email: null, displayName: env.ADMIN_DISPLAY_NAME })
    expect(account.passwordHash).not.toBe(env.ADMIN_PASSWORD)
    expect(await bcrypt.compare(env.ADMIN_PASSWORD, account.passwordHash!)).toBe(true)
    const client = request.agent(app)
    const login = await client.post('/api/auth/login').send({ login: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD })
    expect(login.status).toBe(200)
    expect(login.body.role).toBe('ADMIN')
    expect(login.body.passwordHash).toBeUndefined()
    expect((await client.get('/api/admin/overview')).status).toBe(200)
    expect(await prisma.auditLog.count({ where: { targetId: account.id, action: 'ADMIN_ENV_CREATE' } })).toBe(1)
  })

  it('keeps the same account, password hash and sessions on repeated startup', async () => {
    const env = config()
    await bootstrapAdmin(prisma, env)
    const before = await prisma.account.findUniqueOrThrow({ where: { username: env.ADMIN_USERNAME } })
    await prisma.session.create({ data: { accountId: before.id, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) } })
    expect(await bootstrapAdmin(prisma, env)).toMatchObject({ status: 'unchanged' })
    const after = await prisma.account.findUniqueOrThrow({ where: { username: env.ADMIN_USERNAME } })
    expect(after.id).toBe(before.id)
    expect(after.passwordHash).toBe(before.passwordHash)
    expect(await prisma.session.count({ where: { accountId: after.id } })).toBe(1)
    expect(await prisma.auditLog.count({ where: { targetId: after.id } })).toBe(1)
  })

  it('syncs configured role and password changes and invalidates old sessions', async () => {
    const env = config()
    await bootstrapAdmin(prisma, env)
    const account = await prisma.account.update({ where: { username: env.ADMIN_USERNAME }, data: { role: 'PLAYER' } })
    await prisma.session.create({ data: { accountId: account.id, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) } })
    const changed = { ...env, ADMIN_PASSWORD: 'Changed-admin-password-43', ADMIN_EMAIL: env.ADMIN_USERNAME + '@example.test' }
    expect(await bootstrapAdmin(prisma, changed)).toMatchObject({ status: 'updated' })
    const updated = await prisma.account.findUniqueOrThrow({ where: { id: account.id } })
    expect(updated).toMatchObject({ role: 'ADMIN', email: changed.ADMIN_EMAIL })
    expect(await prisma.session.count({ where: { accountId: account.id } })).toBe(0)
    expect(await bcrypt.compare(env.ADMIN_PASSWORD, updated.passwordHash!)).toBe(false)
    expect(await bcrypt.compare(changed.ADMIN_PASSWORD, updated.passwordHash!)).toBe(true)
  })

  it('rolls back an update if the configured email belongs to another account', async () => {
    const first = config(), second = config()
    await bootstrapAdmin(prisma, first)
    const email = second.ADMIN_USERNAME + '@example.test'
    await bootstrapAdmin(prisma, { ...second, ADMIN_EMAIL: email })
    const before = await prisma.account.findUniqueOrThrow({ where: { username: first.ADMIN_USERNAME } })
    await expect(bootstrapAdmin(prisma, { ...first, ADMIN_PASSWORD: 'A-new-password-42', ADMIN_EMAIL: email })).rejects.toThrow()
    const after = await prisma.account.findUniqueOrThrow({ where: { id: before.id } })
    expect(after.passwordHash).toBe(before.passwordHash)
    expect(after.email).toBeNull()
    expect(await prisma.auditLog.count({ where: { targetId: before.id } })).toBe(1)
  })
})
