import type { Account } from '@prisma/client'
import type { Response } from 'express'
import type { IncomingHttpHeaders } from 'node:http'
import type {
  CookieWriter,
  SessionCookieOptions
} from '../../modules/auth/interfaces/auth.interface.js'
import type { createHttpContext } from '../middlewares/http.context.js'
export type ServiceRequest = {
  body: unknown
  params: Record<string, unknown>
  query: Record<string, unknown>
  headers: IncomingHttpHeaders
  socket: { remoteAddress?: string }
}
export type ServiceOperation = (
  input: ServiceRequest,
  result: ServiceResponse,
  actor: { account: Account; sessionId?: string }
) => Promise<unknown>
export class ServiceResponse implements CookieWriter {
  private statusCode = 200
  private cookies: Array<{ name: string; value?: string; options: SessionCookieOptions }> = []
  status(code: number) {
    this.statusCode = code
    return this
  }
  cookie(name: string, value: string, options: SessionCookieOptions) {
    this.cookies.push({ name, value, options })
    return this
  }
  clearCookie(name: string, options: SessionCookieOptions) {
    this.cookies.push({ name, options })
    return this
  }
  apply(response: Response) {
    response.status(this.statusCode)
    for (const item of this.cookies) {
      if (item.value === undefined) response.clearCookie(item.name, item.options)
      else response.cookie(item.name, item.value, item.options)
    }
  }
}
export type HttpContext = ReturnType<typeof createHttpContext>
export type ApplicationContext = Omit<HttpContext, 'router' | 'endpoint'>
