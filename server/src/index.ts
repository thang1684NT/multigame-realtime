import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { createApp } from './app.js'

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT phải là số nguyên từ 1 đến 65535.')
}

const prisma = new PrismaClient()
await prisma.$connect()
const server = createApp(prisma).listen(port, '127.0.0.1', () => {
  console.log('API running at http://127.0.0.1:' + port)
})

function stop() {
  server.close(() => {
    void prisma.$disconnect()
  })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
