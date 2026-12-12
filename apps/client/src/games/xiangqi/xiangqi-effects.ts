import type { XiangqiPiece, XiangqiState } from '@multigame/contracts/xiangqi'
import { squareIndex } from '@multigame/xiangqi-rules'

export type XiangqiImpact = {
  id: string; square: number; color: XiangqiPiece['color']; role: XiangqiPiece['role'] | null
  kind: 'move' | 'capture' | 'check' | 'checkmate'; finishing: boolean; check: boolean
}
export type XiangqiEffectSnapshot = { matchId?: string; state: XiangqiState }

// Compare public snapshots only. Catch-up, reconnect and repeated publications must not replay a strike.
export function xiangqiImpact(previous: XiangqiEffectSnapshot | null, current: XiangqiEffectSnapshot): XiangqiImpact | null {
  if (!previous || previous.matchId !== current.matchId || previous.state.winner) return null
  const before = previous.state, after = current.state, move = after.moves.at(-1)
  if (!move || after.moves.length !== before.moves.length + 1) return null
  if (after.reason === 'CHECKMATE' && after.winner && after.winner !== 'DRAW') {
    const square = after.board.findIndex(piece => piece?.role === 'K' && piece.color !== after.winner)
    const general = after.board[square]
    if (general) return { id: `${current.matchId}:mate:${after.moves.length}`, square, color: general.color, role: 'K', kind: 'checkmate', finishing: true, check: true }
  }
  if (after.captures.length === before.captures.length + 1) {
    const square = squareIndex(move.to), captured = before.board[square]
    if (!captured) return null
    // An unrevealed victim stays blank, including in the capturer's effects and notice.
    return { id: `${current.matchId}:${after.moves.length}`, square, color: captured.color, role: captured.revealed ? captured.role : null, kind: 'capture', finishing: false, check: after.check && !after.winner }
  }
  if (after.check && !after.winner) {
    const square = after.board.findIndex(piece => piece?.role === 'K' && piece.color === after.turn)
    const general = after.board[square]
    if (general) return { id: `${current.matchId}:check:${after.moves.length}`, square, color: general.color, role: 'K', kind: 'check', finishing: false, check: true }
  }
  const destination = squareIndex(move.to), landed = after.board[destination]
  if (landed) return { id: `${current.matchId}:move:${after.moves.length}`, square: destination, color: landed.color, role: landed.revealed ? landed.role : null, kind: 'move', finishing: false, check: false }
  return null
}
