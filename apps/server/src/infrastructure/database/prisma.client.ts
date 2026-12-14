import { PrismaClient } from '@prisma/client'
export async function createDatabaseClient() { const Client = process.env.VITEST || process.env.LOCAL_TEST_DATABASE ? (await import(new URL('../../../prisma/test-client/index.js', import.meta.url).href)).PrismaClient as typeof PrismaClient : PrismaClient; return new Client({ datasourceUrl: process.env.DATABASE_URL }) }
