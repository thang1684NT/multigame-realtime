/**
 * Prisma error code by shape, not `instanceof`: the SQLite test/local client ships its own error classes,
 * so class checks against `@prisma/client` miss them.
 */
export function prismaErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('name' in error)) return undefined
  const { name } = error as { name: unknown }
  if (name === 'PrismaClientKnownRequestError' && 'code' in error) return String((error as { code: unknown }).code)
  if (name === 'PrismaClientInitializationError' && 'errorCode' in error)
    return (error as { errorCode?: string }).errorCode
  return undefined
}

/** Error class and Prisma code only: messages may embed hosts, SQL or user input, so they are never logged. */
export function errorSummary(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error
  const code = prismaErrorCode(error)
  return code ? `${name} (${code})` : name
}

// Deliberately accept a static event name rather than database errors or request bodies.
export const logger = { error(event: string) { console.error('[multigame] ' + event) }, info(event: string) { console.info('[multigame] ' + event) } }
