export type AdminUser = {
  id: string; username: string | null; displayName: string; email?: string | null
  avatarUrl: string | null; role: string; isGuest: boolean; online: boolean
  bannedUntil: string | null; createdAt: string; managedByEnv: boolean
  balance: number; ownedSkins: number
}
export type AdminPage<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number }
export type AdminAudit = {
  id: string; actorId: string; actorName: string; action: string
  targetId: string | null; targetName: string | null; details: Record<string, unknown>; createdAt: string
}
export type AdminStatsSection = 'counters' | 'period' | 'series' | 'recentUsers' | 'recentAudit' | 'activity'
/** Each section loads independently; a failed section is listed in `errors` and its fields are null/empty. */
export type AdminStats = {
  from: string; to: string; updatedAt: string
  totals: { registered: number | null; guests: number | null; banned: number | null; online: number | null; rooms: number | null; openReports: number | null; skins: number | null }
  period: { newUsers: number; finishedMatches: number; abortedMatches: number; purchases: number; spentCoins: number } | null
  previous: { newUsers: number; finishedMatches: number; purchases: number } | null
  series: Array<{ date: string; users: number; matches: number; purchases: number }>
  games: Array<{ game: string; count: number }>
  recentUsers: AdminUser[]
  recentAudit: AdminAudit[]
  /** Distinct registered accounts that played a match in the last 1/7/30 days (rolling). */
  activity: { dau: number; wau: number; mau: number } | null
  errors: Partial<Record<AdminStatsSection, string>>
}
export type AdminUserDetail = {
  user: AdminUser
  ratings: Array<{ game: string; rating: number; played: number; wins: number; losses: number; draws: number }>
  recentMatches: Array<{ id: string; game: string; status: string; endedAt: string | null }>
  audit: AdminAudit[]
  /** Bans and unbans from the audit log, newest first. */
  banHistory: Array<{
    at: string
    kind: 'BAN' | 'UNBAN'
    days: number
    reason: string | null
    actorId: string
    actorName: string
  }>
  /** Escalation hint for the next ban: double the last ban, capped at 365 days. */
  suggestedBanDays: number
  /** null when the appeals table is not deployed yet. */
  appeals: Array<{
    id: string
    text: string
    status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
    note: string | null
    createdAt: string
    reviewedAt: string | null
  }> | null
}
