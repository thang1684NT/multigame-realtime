import type { DrawStroke, GameKey } from '@multigame/contracts'
import type { XiangqiPiece, XiangqiMove, XiangqiVariant } from '@multigame/contracts/xiangqi'
export type Match = {
  xiangqiVariant?: XiangqiVariant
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
    payload: { row?: number; col?: number; from?: string; to?: string; piece?: XiangqiPiece }
    at: number
  }>
  finalState?: {
    pgn?: string
    moves?: string[] | XiangqiMove[]
    variant?: XiangqiVariant
    strokes?: DrawStroke[]
    board?: Array<Array<string | null>> | Array<XiangqiPiece | null>
    scores?: Record<string, { nickname: string; score: number }>
  }
}
export type MatchPage = { items: Match[]; nextCursor: string | null }
