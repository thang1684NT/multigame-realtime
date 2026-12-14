import type { UnoCard, UnoColor, UnoPlacement } from '@multigame/contracts/uno'

export type { UnoAction, UnoCard, UnoColor, UnoCardType, UnoPlacement, UnoPublicState, UnoSeat } from '@multigame/contracts/uno'

export type UnoPlayerRef = { socketId: string; nickname: string }
export type UnoCallWindow = { socketId: string; expiresAt: number }

export type UnoGameState = {
  status: 'PLAYING' | 'FINISHED'
  startsAt: number
  turnSeconds: number
  turnDeadlineAt: number
  order: string[]
  nicknames: Record<string, string>
  hands: Record<string, UnoCard[]>
  drawPile: UnoCard[]
  discardPile: UnoCard[]
  currentColor: UnoColor
  direction: 1 | -1
  currentIndex: number
  drawnCardId: string | null
  /** Earliest deadline, also used by the room scheduler and older snapshots. */
  unoWindow: UnoCallWindow | null
  /** Later calls can overlap while play continues. Only the viewer's window takes precedence in public state. */
  pendingUnoWindows?: UnoCallWindow[]
  unoCalledSocketIds: string[]
  winnerSocketId: string | null
  /** Seats whose player left the room mid-game; skipped like disconnected seats. */
  departedSocketIds: string[]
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

export type UnoActionResult =
  | { ok: true; state: UnoGameState }
  | { ok: false; error: string }
