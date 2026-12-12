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
export type AdminStats = {
  from: string; to: string; updatedAt: string
  totals: { registered: number; guests: number; banned: number; online: number | null; rooms: number | null; openReports: number; skins: number }
  period: { newUsers: number; finishedMatches: number; abortedMatches: number; purchases: number; spentCoins: number }
  previous: { newUsers: number; finishedMatches: number; purchases: number }
  series: Array<{ date: string; users: number; matches: number; purchases: number }>
  games: Array<{ game: string; count: number }>
  recentUsers: AdminUser[]
  recentAudit: AdminAudit[]
}
export type AdminUserDetail = {
  user: AdminUser
  ratings: Array<{ game: string; rating: number; played: number; wins: number; losses: number; draws: number }>
  recentMatches: Array<{ id: string; game: string; status: string; endedAt: string | null }>
  audit: AdminAudit[]
}
