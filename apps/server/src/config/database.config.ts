import { loadEnvironment } from './env.config.js'
import { createDatabaseClient } from '../infrastructure/database/prisma.client.js'
loadEnvironment()
export const prisma = await createDatabaseClient()
