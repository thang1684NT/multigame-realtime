export type XiangqiVariant = 'OPEN' | 'HIDDEN'
export type XiangqiClockPreset = 'BLITZ' | 'RAPID' | 'LONG'
export type XiangqiCasualClock = { timeSeconds: number; increment: number; turnSeconds: number }
export const XIANGQI_CLOCKS: Record<XiangqiClockPreset, { label: string; clock: string; seconds: number; increment: number }>
export const XIANGQI_CASUAL_DEFAULT: XiangqiCasualClock
export type XiangqiColor = 'r' | 'b'
export type XiangqiPieceType = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P'
export type XiangqiPiece = { color: XiangqiColor; role: XiangqiPieceType; identity: XiangqiPieceType | null; revealed: boolean }
export type XiangqiCapture = { by: XiangqiColor; color: XiangqiColor; identity: XiangqiPieceType | null; revealed: boolean }
export type XiangqiMove = { from: string; to: string; piece: XiangqiPiece }
export type XiangqiState = {
  variant: XiangqiVariant
  board: Array<XiangqiPiece | null>
  moves: XiangqiMove[]
  captures: XiangqiCapture[]
  turn: XiangqiColor
  check: boolean
  winner: XiangqiColor | 'DRAW' | null
  reason: string | null
  players: Record<XiangqiColor, { socketId: string; nickname: string }>
  remaining: Record<XiangqiColor, number>
  incrementMs: number
  turnSeconds: number
  turnDeadlineAt: number
  startsAt: number
  lastTick: number
  drawOffer: string | null
}
export type XiangqiRating = { id?: string; variant: XiangqiVariant; rating: number; peakRating: number; placementPlayed: number; played: number; wins: number; losses: number; draws: number }
export const XIANGQI_VARIANTS: Record<XiangqiVariant, { label: string }>
export const XIANGQI_RANKED: { seconds: 1200; increment: 0; turnSeconds: 60 }
export type XiangqiRank = { key: string; label: string; min: number; max: number | null }
export const XIANGQI_RANKS: XiangqiRank[]
export function xiangqiRank(rating: number): XiangqiRank
export const XIANGQI_PIECE_NAMES: Record<XiangqiPieceType, string>
export const XIANGQI_GLYPHS: Record<XiangqiColor, Record<XiangqiPieceType, string>>
