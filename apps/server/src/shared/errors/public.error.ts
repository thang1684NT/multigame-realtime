export class PublicError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message)
  }
}
export function hasDatabaseCode(error: unknown, code: string) {
  return error instanceof Error && 'code' in error && error.code === code
}
