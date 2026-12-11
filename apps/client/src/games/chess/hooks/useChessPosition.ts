import { useMemo } from 'react'
import { Chess, type Square } from 'chess.js'
import type { ChessState } from '@multigame/contracts'

export function chessPositionView(state: Pick<ChessState, 'fen' | 'pgn'>) {
  const position = new Chess(state.fen),
    replay = new Chess()
  if (state.pgn) replay.loadPgn(state.pgn)
  const history = state.pgn ? replay.history({ verbose: true }) : []
  const captured: Record<'w' | 'b', string[]> = { w: [], b: [] }
  for (const move of history)
    if (move.captured)
      captured[move.color].push(move.color === 'w' ? move.captured : move.captured.toUpperCase())
  const cells = position
    .board()
    .flat()
    .map((piece) => (piece ? (piece.color === 'w' ? piece.type.toUpperCase() : piece.type) : ''))
  const checkedKing = position.isCheck()
    ? position
        .board()
        .flat()
        .find((piece) => piece?.type === 'k' && piece.color === position.turn())?.square
    : undefined
  return { position, history, captured, cells, checkedKing, lastMove: history.at(-1) }
}
export function useChessPosition(state: ChessState, selected = '') {
  const view = useMemo(() => chessPositionView(state), [state.fen, state.pgn])
  const legal = useMemo(
    () =>
      selected
        ? view.position.moves({ square: selected as Square, verbose: true }).map((move) => move.to)
        : [],
    [view, selected]
  )
  return { ...view, legal }
}
