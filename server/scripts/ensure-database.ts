import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

// Open the SQLite file before Prisma Migrate runs, including on a fresh Windows checkout.
const prisma = new PrismaClient()
try {
  await prisma.$connect()
} finally {
  await prisma.$disconnect()
}
