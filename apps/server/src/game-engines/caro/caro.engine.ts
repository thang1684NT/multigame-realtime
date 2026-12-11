export { CARO_BOARD_SIZE, CARO_WIN_LENGTH } from './caro.types.js'
import { CARO_BOARD_SIZE } from './caro.types.js'
import { findWinningLine } from './caro.rules.js'
import { inBounds } from './caro.validator.js'

import type { CaroGameState, CaroPlayerPair, Coord, Stone } from '@multigame/contracts'
export type { CaroGameState, CaroPlayerPair, Coord, Stone } from '@multigame/contracts'

function cloneState(state: CaroGameState): CaroGameState {
  return {
    startsAt: state.startsAt,
    lastSkippedTurn: state.lastSkippedTurn,
    turnDeadlineAt: state.turnDeadlineAt,
    turnSeconds: state.turnSeconds,
    ...(state.history ? { history: state.history.map((move) => ({ ...move })) } : {}),
    ...(state.clock ? { clock: { ...state.clock, remaining: { ...state.clock.remaining } } } : {}),
    drawOffer: state.drawOffer,
    undoOffer: state.undoOffer,
    board: state.board.map((row) => [...row]),
    currentTurn: state.currentTurn,
    moveCount: state.moveCount,
    winner: state.winner,
    winningLine: state.winningLine ? state.winningLine.map((cell) => ({ ...cell })) : null,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    players: {
      X: { ...state.players.X },
      O: { ...state.players.O }
    }
  }
}

export const caroEngine = {
  onStart(players: CaroPlayerPair): CaroGameState {
    const board = Array.from({ length: CARO_BOARD_SIZE }, () =>
      Array.from<Stone | null>({ length: CARO_BOARD_SIZE }).fill(null)
    )
    return {
      history: [],
      drawOffer: null,
      board,
      currentTurn: 'X',
      moveCount: 0,
      winner: null,
      winningLine: null,
      lastMove: null,
      players: {
        X: { ...players.X },
        O: { ...players.O }
      }
    }
  },

  onAction(
    state: CaroGameState,
    socketId: string,
    action: Coord
  ): { ok: true; state: CaroGameState } | { ok: false; error: string } {
    if (state.winner !== null) {
      return { ok: false, error: 'Ván chơi đã kết thúc.' }
    }

    let mark: Stone | null = null
    if (state.players.X.socketId === socketId) {
      mark = 'X'
    } else if (state.players.O.socketId === socketId) {
      mark = 'O'
    }

    if (!mark) {
      return { ok: false, error: 'Bạn không phải người chơi trong ván này.' }
    }

    if (mark !== state.currentTurn) {
      return { ok: false, error: 'Chưa đến lượt của bạn.' }
    }

    if (!inBounds(action.row, action.col)) {
      return { ok: false, error: 'Tọa độ nước đi nằm ngoài bàn cờ 15x15.' }
    }

    if (state.board[action.row]?.[action.col] !== null) {
      return { ok: false, error: 'Ô này đã có quân cờ.' }
    }

    const next = cloneState(state)
    next.board[action.row][action.col] = mark
    next.history = [...(state.history ?? []), { row: action.row, col: action.col, mark }]
    next.drawOffer = null
    next.moveCount += 1
    next.lastMove = { row: action.row, col: action.col, mark }

    const winningLine = findWinningLine(next.board, action.row, action.col, mark)
    if (winningLine) {
      next.winner = mark
      next.winningLine = winningLine
    } else if (next.moveCount >= CARO_BOARD_SIZE * CARO_BOARD_SIZE) {
      next.winner = 'DRAW'
    } else {
      next.currentTurn = mark === 'X' ? 'O' : 'X'
    }

    return { ok: true, state: next }
  },

  getPublicState(state: CaroGameState): CaroGameState {
    return cloneState(state)
  },

  isFinished(state: CaroGameState): boolean {
    return state.winner !== null
  },

  getResult(state: CaroGameState) {
    return {
      winner: state.winner,
      winningLine: state.winningLine ? state.winningLine.map((cell) => ({ ...cell })) : null
    }
  }
}

