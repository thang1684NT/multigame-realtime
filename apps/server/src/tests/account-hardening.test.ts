import { randomBytes, randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Account } from '@prisma/client'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { Accounts, accountEvents, hashToken } from '../modules/auth/services/auth.service.js'
import { UsersHttpRepository } from '../modules/users/repositories/users.http.repository.js'
import { createUsersService } from '../modules/users/services/users.application.service.js'
import { ServiceResponse } from '../shared/interfaces/application.interface.js'
import { createHttpContext } from '../shared/middlewares/http.context.js'

const prefix = 'hard_' + randomUUID().replaceAll('-', '').slice(0, 10)
const password = randomUUID()
const accounts = new Accounts(prisma)
const users = new UsersHttpRepository(prisma)
let admin: Account, player: Account

async function sessionFor(account: Account, ageMs = 0) {
  const token = randomBytes(32).toString('hex')
  const session = await prisma.session.create({
    data: {
      accountId: account.id,
      tokenHash: hashToken(token),
      createdAt: new Date(Date.now() - ageMs),
      expiresAt: new Date(Date.now() + 3600_000)
    }
  })
  return { token, session }
}

beforeAll(async () => {
  const passwordHash = await bcrypt.hash(password, 4)
  const create = (role: string) => prisma.account.create({
    data: { username: prefix + role.toLowerCase(), displayName: role, role, isGuest: false, passwordHash }
  })
  admin = await create('ADMIN')
  player = await create('PLAYER')
})

afterEach(() => { vi.unstubAllEnvs() })
afterAll(async () => {
  if (admin) await prisma.auditLog.deleteMany({ where: { actorId: admin.id } })
  await prisma.account.deleteMany({ where: { username: { startsWith: prefix } } })
})

describe('password change', () => {
  it('rotates all sessions, evicts cached credentials and returns only the replacement cookie', async () => {
    const caller = await sessionFor(player)
    const other = await sessionFor(player)
    expect((await accounts.session(other.token))?.accountId).toBe(player.id)
    const newPassword = randomUUID()
    const response = await request(app).post('/api/me/password').auth(caller.token, { type: 'bearer' })
      .send({ oldPassword: password, newPassword })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ ok: true, account: { id: player.id } })
    expect(response.body.account).not.toHaveProperty('passwordHash')
    expect(await accounts.session(other.token, { cached: true })).toBeNull()
    expect(await accounts.session(caller.token)).toBeNull()
    expect(await prisma.session.count({ where: { accountId: player.id } })).toBe(1)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    expect((await request(app).get('/api/me').set('Cookie', cookie)).body.id).toBe(player.id)
    const updated = await prisma.account.findUniqueOrThrow({ where: { id: player.id } })
    expect(await bcrypt.compare(newPassword, updated.passwordHash!)).toBe(true)
  })

  it('rejects a stale verified hash and a revoked caller without touching other sessions', async () => {
    const { session, token } = await sessionFor(admin)
    const replacement = accounts.prepareSession(admin.id).data
    const differentHash = await bcrypt.hash(randomUUID(), 4)
    expect(await users.changePassword(session.id, differentHash, differentHash, replacement)).toBeNull()
    expect(await users.changePassword(randomUUID(), admin.passwordHash!, differentHash, replacement)).toBeNull()
    expect((await accounts.session(token))?.account.passwordHash === admin.passwordHash).toBe(true)
  })

  it('rolls back without revoking sockets or setting a cookie if replacement storage fails', async () => {
    const { session, token } = await sessionFor(admin)
    const occupied = await sessionFor(player)
    const context = createHttpContext(prisma)
    const replacement = context.accounts.prepareSession(admin.id)
    replacement.data.tokenHash = occupied.session.tokenHash
    vi.spyOn(context.accounts, 'prepareSession').mockReturnValue(replacement)
    const response = new ServiceResponse()
    const cookie = vi.spyOn(response, 'cookie')
    const revoked = vi.fn()
    accountEvents.on('revoked', revoked)
    try {
      const service = createUsersService(context, users)
      await expect(service.postMePassword(
        { body: { oldPassword: password, newPassword: randomUUID() }, params: {}, query: {}, headers: {}, socket: {} },
        response,
        { account: admin, sessionId: session.id }
      )).rejects.toMatchObject({ code: 'P2002' })
      expect(cookie.mock.calls.length).toBe(0)
      expect(revoked).not.toHaveBeenCalled()
      expect((await accounts.session(token))?.account.passwordHash === admin.passwordHash).toBe(true)
    } finally {
      accountEvents.off('revoked', revoked)
      vi.restoreAllMocks()
    }
  })
})

describe('staff session safeguards', () => {
  it('enforces the byte limit and requires confirmation for moderator creation only', async () => {
    vi.stubEnv('ADMIN_STEP_UP_REQUIRED', '1')
    const { token } = await sessionFor(admin)
    const post = (path: string, body: object) => request(app).post('/api/admin/' + path).auth(token, { type: 'bearer' }).send(body)
    const input = { username: prefix + 'new', displayName: 'New user', password: 'á'.repeat(36) }
    expect((await post('users', { ...input, password: input.password + 'x' })).status).toBe(400)
    expect((await post('users', input)).body.role).toBe('PLAYER')
    const moderator = { ...input, username: prefix + 'mod', role: 'MODERATOR' }
    const denied = await post('users', moderator)
    expect(denied.status).toBe(403)
    expect(denied.body.code).toBe('STEP_UP_REQUIRED')
    expect(await prisma.account.count({ where: { username: moderator.username } })).toBe(0)
    expect((await post('step-up', { password })).status).toBe(200)
    expect((await post('users', moderator)).body.role).toBe('MODERATOR')
  })

  it.each(['users', 'export/users'])('revokes only the idle session on /admin/%s', async (path) => {
    vi.stubEnv('ADMIN_SESSION_IDLE_MINUTES', '1')
    const stale = await sessionFor(admin, 120_000)
    const fresh = await sessionFor(admin)
    expect((await accounts.session(stale.token))?.accountId).toBe(admin.id)
    const revoked = vi.fn()
    accountEvents.on('revoked', revoked)
    try {
      const response = await request(app).get('/api/admin/' + path).auth(stale.token, { type: 'bearer' })
      expect(response.status).toBe(401)
      expect(response.body.code).toBe('ADMIN_IDLE')
      expect(revoked).toHaveBeenCalledTimes(1)
      expect(revoked.mock.calls[0][0].tokenHash === stale.session.tokenHash).toBe(true)
      expect(await accounts.session(stale.token, { cached: true })).toBeNull()
      expect((await accounts.session(fresh.token))?.accountId).toBe(admin.id)
    } finally {
      accountEvents.off('revoked', revoked)
    }
  })
})
