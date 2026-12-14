import { useMemo } from 'react'
import { Chess, type Square } from 'chess.js'
import type { ChessState } from '@multigame/contracts'

export function replayChessPosition(state: { pgn?: string; moves?: string[] }, step?: number) {
  const initialFen = state.pgn?.match(/^\[FEN "([^"]+)"\]/m)?.[1]
  const chess = new Chess(initialFen)
  if (state.moves?.includes('--') || (step !== undefined && state.moves)) {
    for (const move of state.moves!.slice(0, step)) chess.move(move === '--' ? null : move)
  } else if (state.pgn) {
    chess.loadPgn(state.pgn)
    if (step !== undefined) {
      const moves = chess.history()
      chess.load(initialFen ?? new Chess().fen())
      for (const move of moves.slice(0, step)) chess.move(move)
    }
  }
  return chess
}

export function chessPositionView(state: Pick<ChessState, 'fen' | 'pgn'> & Partial<Pick<ChessState, 'moves'>>) {
  const position = new Chess(state.fen),
    replay = replayChessPosition(state)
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
  const lastMove = history.at(-1)
  return { position, history, captured, cells, checkedKing, lastMove: lastMove?.san === '--' ? undefined : lastMove }
}
export function useChessPosition(state: ChessState, selected = '') {
  const view = useMemo(() => chessPositionView(state), [state.fen, state.pgn, state.moves])
  const legal = useMemo(
    () =>
      selected
        ? view.position.moves({ square: selected as Square, verbose: true }).map((move) => move.to)
        : [],
    [view, selected]
  )
  return { ...view, legal }
}
