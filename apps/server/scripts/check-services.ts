import { loadEnvironment } from '../src/config/env.config.js'
import { PrismaClient } from '@prisma/client'
import { connectRedis } from '../src/config/redis.config.js'

loadEnvironment()
const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
try {
  await prisma.$queryRaw`SELECT 1`
  console.log('PostgreSQL: connected')
} catch { console.log('PostgreSQL: unavailable (credentials redacted)'); process.exitCode = 1 }
finally { await prisma.$disconnect() }
try {
  const redis = await connectRedis()
  console.log('Redis TLS: PONG')
  redis.destroy()
} catch { console.log('Redis: unavailable (credentials redacted)'); process.exitCode = 1 }
