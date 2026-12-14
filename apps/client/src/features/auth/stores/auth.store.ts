import type { Account } from '../types'
export type AuthSlice = { account: Account | null; sessionReady: boolean }
export const createAuthSlice = (): AuthSlice => ({ account: null, sessionReady: false })
