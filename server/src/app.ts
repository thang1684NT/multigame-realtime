import express, { type ErrorRequestHandler } from 'express'
import { Prisma, type PrismaClient } from '@prisma/client'
import { createRoomsRouter } from './routes/rooms.js'

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error)
    return
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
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
  console.error(error)
  response.status(500).json({ error: 'Máy chủ không thể xử lý yêu cầu.' })
}

export function createApp(prisma: PrismaClient) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '16kb' }))
  app.use('/api/rooms', createRoomsRouter(prisma))
  app.use((_request, response) => {
    response.status(404).json({ error: 'Không tìm thấy đường dẫn.' })
  })
  app.use(handleError)
  return app
}
