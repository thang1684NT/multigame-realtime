export type UnoRank = {
  key: string
  name: string
  label: string
  min: number
  max: number | null
}
export const UNO_RANKS: UnoRank[]
export function unoRank(rating: number): UnoRank
export const UNO_START_RATING: 400
export const UNO_RANKED_PLAYERS: 4
export const UNO_MIN_PLAYERS: 2
export const UNO_MAX_PLAYERS: 6
export const UNO_TURN_SECONDS: 30
export const UNO_CALL_WINDOW_MS: 5000
export const UNO_CARDS_PER_PLAYER: 7

export type UnoColor = 'RED' | 'YELLOW' | 'GREEN' | 'BLUE'
export type UnoCardType = 'NUMBER' | 'SKIP' | 'REVERSE' | 'DRAW_TWO' | 'WILD' | 'WILD_DRAW_FOUR'
export type UnoCard = {
  id: string
  color: UnoColor | 'WILD'
  type: UnoCardType
  /** Face value for NUMBER cards (0-9), otherwise null. */
  value: number | null
}
export type UnoAction =
  | { type: 'play'; cardId: string; chosenColor?: UnoColor }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callUno' }
export type UnoSeat = {
  socketId: string
  nickname: string
  cardCount: number
  connected: boolean
}
export type UnoPlacement = {
  socketId: string
  /** 1-based finishing place. */
  place: number
  /** Points still held at the end of the round (winner: 0). */
  handPoints: number
}
export type UnoPublicState = {
  status: 'PLAYING' | 'FINISHED'
  startsAt: number
  turnSeconds: number
  turnDeadlineAt: number
  /** The viewer's own hand; empty for spectators. */
  hand: UnoCard[]
  seats: UnoSeat[]
  drawPileCount: number
  discardTop: UnoCard | null
  currentColor: UnoColor | null
  direction: 1 | -1
  currentSocketId: string | null
  /** Card drawn this turn (only visible to the player who drew it). */
  drawnCardId: string | null
  unoWindow: { socketId: string; expiresAt: number } | null
  unoCalledSocketIds: string[]
  winnerSocketId: string | null
  placements: UnoPlacement[] | null
  awardPoints: number
  turnCount: number
  lastAction: {
    socketId: string
    type: 'play' | 'draw' | 'pass' | 'callUno' | 'timeout' | 'unoPenalty'
    cardId?: string
    chosenColor?: UnoColor
    at: number
  } | null
}
