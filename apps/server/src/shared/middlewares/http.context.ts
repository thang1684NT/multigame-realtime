import { resolveAllowedOrigins } from '../../config/cors.config.js'
import type { Account, Prisma, PrismaClient } from '@prisma/client'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { Accounts, readToken } from '../../modules/auth/services/auth.service.js'
import { matchHistory } from '../../modules/match-history/repositories/match-history.repository.js'
import { Parties } from '../../modules/rooms/services/party.service.js'
import { RoomInvites } from '../../modules/rooms/services/room-invite.service.js'
import type { LobbyStore } from '../../modules/rooms/services/room.service.js'
import { SocketRateLimiter } from '../../realtime/socket-rate-limiter.js'
import { PublicError } from '../errors/public.error.js'
import { prismaErrorCode } from '../../infrastructure/logger/logger.js'
import { consumeAdminWrite } from '../../infrastructure/cache/admin-write-limiter.js'
import { touchAdminSession } from '../../infrastructure/cache/admin-session.js'
import { ServiceResponse, type ServiceOperation } from '../interfaces/application.interface.js'
export function createHttpContext(prisma: PrismaClient, store?: LobbyStore) {
  const router = Router(),
    accounts = new Accounts(prisma),
    parties = new Parties(prisma),
    limits = new SocketRateLimiter()
  router.use((request, response, next) => {
    const origin = request.header('origin')
    const allowed = resolveAllowedOrigins()
    if (origin && !allowed.includes(origin)) {
      response.status(403).json({ error: 'Origin không được phép.' })
      return
    }
    if (origin) {
      response.header('Access-Control-Allow-Origin', origin)
      response.header('Access-Control-Allow-Credentials', 'true')
      response.vary('Origin')
    }
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE')
      response.sendStatus(204)
      return
    }
    if (!limits.consume(request.socket.remoteAddress ?? 'local', 'http', 200, 60_000)) {
      response.status(429).json({ error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' })
      return
    }
    next()
  })
  const endpoint =
    (fn: ServiceOperation, auth = true, registered = false, admin = false) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const session = await accounts.session(readToken(request.headers))
        if (auth && !session) {
          response.status(401).json({ error: 'Phiên đã hết hạn. Vui lòng vào lại.' })
          return
        }
        if (registered && session?.account.isGuest) {
          response.status(403).json({ error: 'Chức năng này cần tài khoản đã đăng ký.' })
          return
        }
        if (admin && !['ADMIN', 'MODERATOR'].includes(session?.account.role ?? '')) {
          response.status(403).json({ error: 'Không có quyền quản trị.' })
          return
        }
        // Admin responses (user data, a one-time generated password) must never be cached.
        if (admin) response.setHeader('Cache-Control', 'no-store')
        // Staff sessions expire after a period without admin activity (ADMIN_SESSION_IDLE_MINUTES).
        if (admin && session && !(await touchAdminSession(session))) {
          await prisma.session.deleteMany({ where: { id: session.id } })
          response.status(401).json({
            error: 'Phiên quản trị đã hết hạn do lâu không hoạt động. Vui lòng đăng nhập lại.',
            code: 'ADMIN_IDLE'
          })
          return
        }
        if (admin && request.method !== 'GET' && session && !(await consumeAdminWrite(session.account.id))) {
          response.setHeader('Retry-After', '60')
          response.status(429).json({
            error: 'Bạn thao tác quản trị quá nhanh. Vui lòng chờ một phút rồi thử lại.',
            code: 'ADMIN_RATE_LIMIT'
          })
          return
        }
        const result = new ServiceResponse()
        const output = await fn(
          {
            body: request.body,
            params: request.params,
            query: request.query,
            headers: request.headers,
            socket: { remoteAddress: request.socket.remoteAddress }
          },
          result,
          { account: session?.account as Account, sessionId: session?.id }
        )
        result.apply(response)
        if (!response.headersSent) response.json(output)
      } catch (error) {
        if (error instanceof PublicError) {
          response.status(error.status).json({ error: error.message, code: error.code })
          return
        }
        if (error instanceof z.ZodError) {
          response.status(400).json({ error: error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.' })
          return
        }
        if (prismaErrorCode(error) === 'P2002') {
          response.status(409).json({ error: 'Username hoặc email đã được dùng.' })
          return
        }
        next(error)
      }
    }
  const accountPair = (a: string, b: string) => ({
    lowId: [a, b].sort()[0],
    highId: [a, b].sort()[1]
  })
  const notify = (accountId: string, text: string, payload: Prisma.InputJsonValue = {}) =>
    prisma.notification.create({ data: { accountId, text, payload } })
  router.get('/health', (_req, res) => res.json({ ok: true, service: 'multigame', version: 1 }))
  return {
    invites: store ? new RoomInvites(prisma, store) : null,
    history: (accountId: string, before?: string, limit?: number) =>
      matchHistory(prisma, accountId, before, limit),
    router,
    prisma,
    store,
    accounts,
    parties,
    limits,
    endpoint,
    accountPair,
    notify
  }
}

