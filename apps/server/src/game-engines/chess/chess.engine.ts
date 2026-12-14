import { Chess, type Square } from 'chess.js'

import type { ChessState } from '@multigame/contracts'
export type { ChessState } from '@multigame/contracts'

export function startChess(
  players: ChessState['players'],
  seconds = 300,
  increment = 0,
  turnSeconds = 30,
  startsAt = Date.now(),
  turnTimeout: ChessState['turnTimeout'] = 'SKIP'
): ChessState {
  const chess = new Chess()
  return {
    startsAt,
    turnSeconds,
    turnTimeout,
    turnDeadlineAt: turnSeconds > 0 ? startsAt + turnSeconds * 1000 : undefined,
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
    lastTick: startsAt,
    drawOffer: null
  }
}

export function chessPosition(state: ChessState) {
  const initialFen = state.pgn.match(/^\[FEN "([^"]+)"\]/m)?.[1]
  const chess = new Chess(state.pgn ? initialFen : state.fen)
  // chess.js can write null moves but its PGN parser cannot read them.
  if (state.moves.includes('--')) {
    for (const move of state.moves) chess.move(move === '--' ? null : move)
  } else if (state.pgn) chess.loadPgn(state.pgn)
  return chess
}

export function tickChess(state: ChessState, now = Date.now()) {
  if (state.winner || now < (state.startsAt ?? 0)) return
  const totalDeadline =
    state.remaining[state.turn] < 0 ? Infinity : state.lastTick + state.remaining[state.turn]
  const turnDeadline = state.turnDeadlineAt ?? Infinity
  if (now >= totalDeadline && totalDeadline <= turnDeadline) {
    state.winner = state.turn === 'w' ? 'b' : 'w'
    state.reason = 'TIMEOUT'
    if (state.remaining[state.turn] >= 0)
      state.remaining[state.turn] = Math.max(
        0,
        state.remaining[state.turn] - Math.max(0, now - state.lastTick)
      )
    state.lastTick = now
    return
  }
  const elapsed = Math.max(0, Math.min(now, turnDeadline) - state.lastTick)
  if (state.remaining[state.turn] >= 0)
    state.remaining[state.turn] = Math.max(0, state.remaining[state.turn] - elapsed)
  state.lastTick = now
  if (now >= turnDeadline) {
    if (state.turnTimeout === 'LOSS') {
      state.winner = state.turn === 'w' ? 'b' : 'w'
      state.reason = 'TURN_TIMEOUT'
      return
    }
    const player = state.players[state.turn], chess = chessPosition(state)
    // A null move preserves PGN/replay. In check, play a legal defense so a king
    // is never left exposed or allowed to be captured after a skipped turn.
    const defense = chess.isCheck() ? chess.moves({ verbose: true })[0] : undefined
    if (defense) chess.move(defense)
    else chess.move(null)
    updatePosition(state, chess)
    state.lastSkippedTurn = {
      socketId: player.socketId,
      nickname: player.nickname,
      at: now,
      ...(defense ? { automaticMove: defense.san } : {})
    }
    state.turnDeadlineAt = now + (state.turnSeconds ?? 30) * 1000
    state.drawOffer = null
  }
}

function updatePosition(state: ChessState, chess: Chess) {
  state.fen = chess.fen()
  state.pgn = chess.pgn()
  state.moves = chess.history()
  state.turn = chess.turn()
  state.check = chess.isCheck()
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
}

export function moveChess(
  state: ChessState,
  socketId: string,
  from: string,
  to: string,
  promotion = 'q'
) {
  if (Date.now() < (state.startsAt ?? 0)) throw new Error('Đang đếm ngược. Sẵn sàng nhé!')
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
  updatePosition(state, chess)
  state.turnDeadlineAt = state.turnSeconds === 0 ? undefined : Date.now() + (state.turnSeconds ?? 30) * 1000
  state.drawOffer = null
  return state
}
