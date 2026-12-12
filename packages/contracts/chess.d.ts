export type ChessPool = 'BLITZ' | 'RAPID' | 'LONG'
export type ChessCasualClock = { timeSeconds: number; increment: number; turnSeconds: number }
export const CHESS_CASUAL_DEFAULT: ChessCasualClock
export type ChessRank = {
  key: string
  name: string
  label: string
  min: number
  max: number | null
}
export type ChessRating = {
  id: string
  pool: ChessPool
  rating: number
  peakRating: number
  placementPlayed: number
  played: number
  wins: number
  losses: number
  draws: number
}
export const CHESS_POOLS: Record<ChessPool, { label: string; clock: string; seconds: number; increment: number; turnSeconds: number }>
export const CHESS_RANKS: ChessRank[]
export function chessRank(rating: number): ChessRank
