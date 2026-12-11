import { Chess, type Square } from 'chess.js'

import type { ChessState } from '@multigame/contracts'
export type { ChessState } from '@multigame/contracts'

export function startChess(
  players: ChessState['players'],
  seconds = 300,
  increment = 0,
  turnSeconds = 30
): ChessState {
  const chess = new Chess()
  return {
    turnSeconds,
    turnDeadlineAt: Date.now() + turnSeconds * 1000,
    fen: chess.fen(),
    pgn: '',
    moves: [],
    turn: 'w',
    check: false,
    winner: null,
    reason: null,
    players,
    remaining: { w: seconds * 1000, b: seconds * 1000 },
    incrementMs: seconds < 0 ? 0 : increment * 1000,
    lastTick: Date.now(),
    drawOffer: null
  }
}

export function chessPosition(state: ChessState) {
  const chess = new Chess()
  if (state.pgn) chess.loadPgn(state.pgn)
  return chess
}

export function tickChess(state: ChessState, now = Date.now()) {
  if (state.winner) return
  const totalDeadline =
    state.remaining[state.turn] < 0 ? Infinity : state.lastTick + state.remaining[state.turn]
  const turnDeadline = state.turnDeadlineAt ?? Infinity
  if (now >= Math.min(totalDeadline, turnDeadline)) {
    state.winner = state.turn === 'w' ? 'b' : 'w'
    state.reason = totalDeadline <= turnDeadline ? 'TIMEOUT' : 'TURN_TIMEOUT'
    if (state.remaining[state.turn] >= 0)
      state.remaining[state.turn] = Math.max(
        0,
        state.remaining[state.turn] - Math.max(0, now - state.lastTick)
      )
    state.lastTick = now
    return
  }
  if (state.remaining[state.turn] < 0) return
  state.remaining[state.turn] = Math.max(
    0,
    state.remaining[state.turn] - Math.max(0, now - state.lastTick)
  )
  state.lastTick = now
  if (state.remaining[state.turn] === 0) {
    state.winner = state.turn === 'w' ? 'b' : 'w'
    state.reason = 'TIMEOUT'
  }
}

export function moveChess(
  state: ChessState,
  socketId: string,
  from: string,
  to: string,
  promotion = 'q'
) {
  tickChess(state)
  if (state.winner) throw new Error('Ván cờ đã kết thúc.')
  if (state.players[state.turn].socketId !== socketId) throw new Error('Chưa đến lượt bạn.')
  const chess = chessPosition(state)
  try {
    chess.move({ from: from as Square, to: to as Square, promotion })
  } catch {
    throw new Error('Nước cờ không hợp lệ.')
  }
  state.remaining[state.turn] += state.incrementMs
  state.fen = chess.fen()
  state.pgn = chess.pgn()
  state.moves = chess.history()
  state.turn = chess.turn()
  state.turnDeadlineAt = Date.now() + (state.turnSeconds ?? 30) * 1000
  state.check = chess.isCheck()
  state.drawOffer = null
  if (chess.isCheckmate()) {
    state.winner = state.turn === 'w' ? 'b' : 'w'
    state.reason = 'CHECKMATE'
  } else if (chess.isDraw()) {
    state.winner = 'DRAW'
    state.reason = chess.isStalemate()
      ? 'STALEMATE'
      : chess.isThreefoldRepetition()
        ? 'REPETITION'
        : chess.isInsufficientMaterial()
          ? 'INSUFFICIENT_MATERIAL'
          : 'FIFTY_MOVE'
  }
  return state
}
