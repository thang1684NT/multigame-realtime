import type { IncomingHttpHeaders } from 'node:http'
export type SessionRequest = { headers: IncomingHttpHeaders }
export type SessionCookieOptions = {
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'lax' | 'strict' | 'none'
  path?: string
  maxAge?: number
}
export interface CookieWriter {
  cookie(name: string, value: string, options: SessionCookieOptions): unknown
  clearCookie(name: string, options: SessionCookieOptions): unknown
}
