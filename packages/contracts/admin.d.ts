export type VirtualGame = 'CHESS' | 'XIANGQI'
export type VirtualClock = 'BULLET' | 'BLITZ' | 'RAPID' | 'STANDARD'
export type VirtualProfile = { id: string; game: VirtualGame; name: string; elo: number; enabled: boolean; avatar?: number }
// Inclusive upper bounds in ascending order. Above the last tier both targets are zero.
export type VirtualAdaptiveTier = { maxOnline: number; waitingPercent: number; exhibitionPercent: number }
export type VirtualGameConfig = {
  waiting: number; exhibition: number; limit: number; adaptive: boolean
  adaptiveTiers?: VirtualAdaptiveTier[] // Older saved games use the server defaults.
  minMinutes: number; maxMinutes: number; openPercent: number; allowSpectators: boolean
  // Relative weights (0..100). At least one positive value in each group.
  clocks: Record<VirtualClock, number>
  elos: Record<string, number> // 1000..2750 by 250
  stakes: Record<string, number> // keys from dashboard.presets, '0' means free practice
}
export type VirtualConfig = { revision: number; games: Record<VirtualGame, VirtualGameConfig>; profiles: VirtualProfile[] }
// Omit fields for random choices. count 1..10. Max 50 waiting, 20 exhibition, limit 0..80, 5..240 minutes.
export type VirtualRoomInput = {
  game: VirtualGame; name?: string; botVsBot?: boolean; clock?: VirtualClock; variant?: 'OPEN' | 'HIDDEN'
  xuStake?: number; elo?: number; profileId?: string; minutes?: number; allowSpectators?: boolean
}
export type VirtualRoomRow = {
  id: string; code: string; name: string; game: VirtualGame; status: string; nickname: string; elo: number
  profileId: string | null; botVsBot: boolean; manual: boolean; retiring: boolean; expiresAt: number | null
  players: number; humans: number; connected: number; bots: number; spectators: number; editable: boolean
  clock: VirtualClock; variant: 'OPEN' | 'HIDDEN' | null; xuStake: number; allowSpectators: boolean
}
export type VirtualDashboard = {
  rooms: VirtualRoomRow[]; config: VirtualConfig; defaults: VirtualConfig; presets: number[]; online: number
  targets: Record<VirtualGame, {waiting: number; exhibition: number}>
  humanRooms: number; occupiedRooms: number; emptyWaitingRooms: number
  capacity: number; virtualCapacity: number; totalRooms: number
}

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
