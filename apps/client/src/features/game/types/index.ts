import type { DrawStroke, GameKey } from '@multigame/contracts'
export type Match = {
  id: string
  game: GameKey
  mode: string
  status: string
  roomCode: string
  startedAt: string
  endedAt: string
  participants: Array<{ socketId: string; nickname: string; accountId?: string }>
  result: { winners: string[]; draw: boolean; reason: string }
  actions?: Array<{
    actor: string
    type: string
    payload: { row?: number; col?: number; from?: string; to?: string }
    at: number
  }>
  finalState?: {
    pgn?: string
    moves?: string[]
    strokes?: DrawStroke[]
    board?: Array<Array<string | null>>
    scores?: Record<string, { nickname: string; score: number }>
  }
}
export type MatchPage = { items: Match[]; nextCursor: string | null }
