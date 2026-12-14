import { Prisma, type PrismaClient } from '@prisma/client'

export async function serialTransaction<T>(db: PrismaClient | Prisma.TransactionClient, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  // Only the outermost caller owns the commit and can retry the complete operation.
  if (!('$transaction' in db)) return operation(db)
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 15000 })
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
      if (attempt < 3 && (code === 'P2034' || code === 'P2002' || code === 'P1008')) continue
      throw error
    }
  }
}
