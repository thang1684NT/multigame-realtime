import type { ServerOptions } from 'socket.io'
import { resolveAllowedOrigins } from './cors.config.js'
export const SOCKET_MAX_HTTP_BUFFER_BYTES = 32 * 1024
export function socketOptions(): Partial<ServerOptions> { const allowedOrigins = resolveAllowedOrigins(); return { serveClient: false, maxHttpBufferSize: SOCKET_MAX_HTTP_BUFFER_BYTES, allowRequest: (request, callback) => callback(null, !request.headers.origin || allowedOrigins.includes(request.headers.origin)), cors: { origin: allowedOrigins, methods: ['GET','POST'] } } }
