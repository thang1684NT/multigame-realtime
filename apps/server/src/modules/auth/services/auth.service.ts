import type { Account, PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import type { CookieWriter, SessionRequest } from '../interfaces/auth.interface.js'
import { AuthRepository } from '../repositories/auth.repository.js'
import { sessionCacheFor } from './session-cache.js'

import { accountEvents } from '../../../infrastructure/messaging/account.events.js'
import { randomDefaultAvatarPath } from '../../media/default-avatars.js'
export { accountEvents } from '../../../infrastructure/messaging/account.events.js'

const cookieName = 'multigame_session'
const ttl = 30 * 24 * 60 * 60 * 1000
export const publicAccount = (account: Account) => ({
  id: account.id,
  username: account.username,
  displayName: account.displayName,
  avatarUrl: account.avatarUrl,
  isGuest: account.isGuest,
  role: account.role,
  settings: account.settings
})
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function readToken(headers: { cookie?: string; authorization?: string }) {
  if (headers.authorization?.startsWith('Bearer ')) return headers.authorization.slice(7)
  return headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)
}

export class Accounts {
  private readonly repository: AuthRepository
  constructor(private readonly prisma: PrismaClient) {
    this.repository = new AuthRepository(prisma)
  }

  async session(token?: string, options: { cached?: boolean } = {}) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
    return sessionCacheFor(this.prisma).get(hashToken(token), async () => {
      const session = await this.repository.sessionFindUnique({
        where: { tokenHash: hashToken(token) },
        include: { account: true }
      })
      if (
        !session ||
        session.expiresAt.getTime() <= Date.now() ||
        (session.account.bannedUntil && session.account.bannedUntil.getTime() > Date.now())
      ) return null
      return session
    }, !options.cached)
  }

  // Keep the raw token private until the session write (including any transaction) commits.
  prepareSession(accountId: string, lastSocketId?: string | null) {
    const token = randomBytes(32).toString('hex')
    return {
      data: {
        accountId,
        tokenHash: hashToken(token),
        lastSocketId,
        expiresAt: new Date(Date.now() + ttl)
      },
      setCookie: (response: CookieWriter) => response.cookie(cookieName, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: ttl
      })
    }
  }

  async issue(account: Account, response: CookieWriter, lastSocketId?: string | null) {
    const session = this.prepareSession(account.id, lastSocketId)
    await this.repository.sessionCreate({ data: session.data })
    session.setCookie(response)
    return publicAccount(account)
  }

  async revokeSession(tokenHash: string) {
    await this.repository.sessionDeleteMany({ where: { tokenHash } })
    accountEvents.emit('revoked', { tokenHash })
  }

  async guest(request: SessionRequest, response: CookieWriter) {
    const current = await this.session(readToken(request.headers))
    if (current) return publicAccount(current.account)
    const account = await this.repository.accountCreate({
      data: { displayName: 'Khách ' + randomBytes(3).toString('hex'), avatarUrl: randomDefaultAvatarPath() }
    })
    return this.issue(account, response)
  }

  async register(
    request: SessionRequest,
    response: CookieWriter,
    input: { username: string; email: string; password: string; displayName: string }
  ) {
    const passwordHash = await bcrypt.hash(input.password, 12)
    const current = await this.session(readToken(request.headers))
    const data = {
      username: input.username.toLowerCase(),
      email: input.email.toLowerCase(),
      passwordHash,
      displayName: input.displayName,
      isGuest: false,
      // Fixed for the account's lifetime until the user customizes it; a guest
      // upgrading keeps the avatar assigned when the guest was created.
      avatarUrl: current?.account.avatarUrl ?? randomDefaultAvatarPath()
    }
    const account = current?.account.isGuest
      ? await this.repository.accountUpdate({ where: { id: current.accountId }, data })
      : await this.repository.accountCreate({ data })
    if (current) await this.revokeSession(current.tokenHash)
    return this.issue(account, response, current?.lastSocketId)
  }

  /** Returns the account only when the password matches (banned or not). */
  async checkCredentials(login: string, password: string) {
    const account = await this.repository.accountFindFirst({
      where: { OR: [{ username: login.toLowerCase() }, { email: login.toLowerCase() }] }
    })
    // Use a real bcrypt check even for unknown accounts to avoid a cheap timing oracle.
    const valid = await bcrypt.compare(
      password,
      account?.passwordHash ?? '$2b$12$Z8KHCjhmwqnkCXz8v6nmZ.gszxr0nbD9ffuS9n9hZFBwXDC9pJXUje'
    )
    return account && valid ? account : null
  }

  /** null = wrong credentials; { bannedUntil } = correct password but the account is banned (no session issued). */
  async login(response: CookieWriter, login: string, password: string) {
    const account = await this.checkCredentials(login, password)
    if (!account) return null
    if (account.bannedUntil && account.bannedUntil.getTime() > Date.now()) return { bannedUntil: account.bannedUntil, accountId: account.id }
    return this.issue(account, response)
  }

  async logout(request: SessionRequest, response: CookieWriter) {
    const token = readToken(request.headers)
    if (token) await this.revokeSession(hashToken(token))
    response.clearCookie(cookieName, { path: '/' })
  }
}

