import { errorSummary, logger, prismaErrorCode } from './infrastructure/logger/logger.js'
import type { PrismaClient } from '@prisma/client'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { prisma as defaultPrisma } from './config/database.config.js'
import { createRoomsRouter } from './modules/rooms/room.module.js'
import type { LobbyStore } from './modules/rooms/services/room.service.js'
import { createPlatformRouter } from './shared/middlewares/platform.routes.js'
import { mediaDeliveryUrl } from './modules/media/media.service.js'

const securityHeaders: RequestHandler = (_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
}

export { errorSummary }

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error)
    return
  }
  if (prismaErrorCode(error) === 'P2025') {
    response.status(404).json({ error: 'Không tìm thấy phòng.' })
    return
  }
  if (error?.type === 'entity.parse.failed' || error instanceof URIError) {
    response.status(400).json({ error: 'Yêu cầu không đúng định dạng.' })
    return
  }
  if (error?.type === 'entity.too.large') {
    response.status(413).json({ error: 'Nội dung yêu cầu quá lớn.' })
    return
  }
  logger.error('HTTP request failed: ' + errorSummary(error))
  response.status(500).json({ error: 'Máy chủ không thể xử lý yêu cầu.' })
}

export function createApp(prismaClient: PrismaClient = defaultPrisma, store?: LobbyStore) {
  const instance = express()
  instance.disable('x-powered-by')
  instance.use(securityHeaders)
  instance.use('/api/admin/skin-assets', express.json({ limit: '6mb' }))
  instance.use('/api/me/avatar', express.json({ limit: '3mb' }))
  instance.use(express.json({ limit: '16kb' }))
  instance.get('/api/media/{*path}', (request, response) => {
    const path = Array.isArray(request.params.path) ? request.params.path.join('/') : request.params.path
    try { response.set('Cache-Control', 'public, max-age=3600').redirect(mediaDeliveryUrl(path ?? '')) }
    catch { response.status(404).json({ error: 'Không tìm thấy ảnh.' }) }
  })
  instance.use('/api', createPlatformRouter(prismaClient, store))
  instance.use('/api/rooms', createRoomsRouter(prismaClient))
  instance.use((_request, response) => {
    response.status(404).json({ error: 'Không tìm thấy đường dẫn.' })
  })
  instance.use(handleError)
  return instance
}

export const app = createApp(defaultPrisma)

