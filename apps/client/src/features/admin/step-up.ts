/**
 * Sensitive admin actions (role change, password reset, coins, close room, CSV export) need the admin's password
 * again. The API answers 403 STEP_UP_REQUIRED; the request layer asks the dialog registered here and, after a
 * successful confirmation, retries once. Without a registered dialog (outside the admin area) it simply fails.
 */
type Handler = () => Promise<boolean>
let handler: Handler | null = null
let pending: Promise<boolean> | null = null

export function registerStepUpHandler(next: Handler | null) {
  handler = next
}

/** Shares one dialog between requests that need confirmation at the same time. */
export function requestStepUp(): Promise<boolean> {
  if (!handler) return Promise.resolve(false)
  pending ??= handler().finally(() => {
    pending = null
  })
  return pending
}

export const STEP_UP_REQUIRED = 'STEP_UP_REQUIRED'
/** Fired when a staff session ended because it was idle too long; the admin layout sends the user to sign in. */
export const ADMIN_SESSION_EXPIRED = 'admin-session-expired'
