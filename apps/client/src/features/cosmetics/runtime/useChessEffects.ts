import { useEffect, useRef, useState } from 'react'
import type { ChessState } from '@multigame/contracts'
import type { Move } from 'chess.js'
import type { CaptureEvent, FinishEvent } from './registry'
import { PIECE_NAMES } from '../../../games/chess/components/ChessPiece'
import { playGameSound } from '../../../games/shared/hooks/turn-sound'

export function useChessEffects(state: ChessState, lastMove: Move | undefined, cells: string[], duration: number) {
  const [capture, setCapture] = useState<CaptureEvent | null>(null)
  const [finish, setFinish] = useState<FinishEvent | null>(null)
  const previous = useRef({ pgn: state.pgn, winner: state.winner })
  useEffect(() => {
    const old = previous.current
    previous.current = { pgn: state.pgn, winner: state.winner }
    if (!state.winner && old.winner) { setFinish(null); setCapture(null) }
    if (state.pgn !== old.pgn && lastMove) {
      playGameSound(lastMove.captured ? 'capture' : 'move')
      if (lastMove.captured) setCapture({
        key: state.pgn, square: lastMove.flags.includes('e') ? lastMove.to[0] + lastMove.from[1] : lastMove.to,
        piece: lastMove.color === 'w' ? lastMove.captured : lastMove.captured.toUpperCase(), name: PIECE_NAMES[lastMove.captured]
      })
    }
    if (state.winner && state.winner !== 'DRAW' && !old.winner) {
      const king = state.winner === 'w' ? 'k' : 'K', index = cells.indexOf(king)
      setFinish({ key: state.pgn + state.reason, square: index < 0 ? 'e4' : 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8)), reason: state.reason })
    }
  }, [state.pgn, state.winner, state.reason, lastMove, cells])
  useEffect(() => {
    if (!capture) return
    const timer = window.setTimeout(() => setCapture(null), duration)
    return () => clearTimeout(timer)
  }, [capture, duration])
  useEffect(() => {
    if (!finish) return
    const timer = window.setTimeout(() => setFinish(null), 3000)
    return () => clearTimeout(timer)
  }, [finish])
  return { capture, finish }
}
