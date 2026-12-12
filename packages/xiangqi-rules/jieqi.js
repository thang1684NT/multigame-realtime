import {
  RED, BLACK, XIANGQI_START_FEN, parseFen, legalMoves, inCheck,
  squareIndex, typeCode, codeType, DRAW_HALFMOVES
} from './index.js'

const identities = ['R', 'R', 'A', 'A', 'C', 'C', 'P', 'P', 'P', 'P', 'P', 'N', 'N', 'B', 'B']

// The caller supplies cryptographically shuffled decks. This package never creates a secret seed.
export function createJieqiState(decks) {
  const roles = parseFen(XIANGQI_START_FEN).board
  const pieces = Array(90).fill(null)
  for (const color of [RED, BLACK]) {
    const deck = decks[color]
    if (deck.length !== 15 || [...deck].sort().join() !== [...identities].sort().join())
      throw new Error('Bộ quân cờ úp không hợp lệ.')
    let next = 0
    roles.forEach((value, index) => {
      if (!value || (value > 0 ? RED : BLACK) !== color) return
      const role = codeType(Math.abs(value))
      pieces[index] = { color, role, identity: role === 'K' ? 'K' : deck[next++], revealed: role === 'K' }
    })
  }
  return { pieces, turn: RED, halfmove: 0, fullmove: 1 }
}

export function publicJieqiPieces(state) {
  return state.pieces.map(piece => piece ? {
    color: piece.color, role: piece.role, revealed: piece.revealed,
    identity: piece.revealed ? piece.role : null
  } : null)
}

export function rolePosition(state) {
  return {
    board: Int8Array.from(state.pieces, piece => piece ? typeCode(piece.role) * (piece.color === RED ? 1 : -1) : 0),
    turn: state.turn, halfmove: state.halfmove, fullmove: state.fullmove
  }
}

function options(state) {
  return {
    freeAdvisors: state.pieces.map(piece => Boolean(piece?.revealed)),
    freeElephants: state.pieces.map(piece => Boolean(piece?.revealed))
  }
}

export function jieqiLegalMoves(state, color = state.turn) {
  return legalMoves(rolePosition(state), color, options(state))
}

export function jieqiInCheck(state) {
  return inCheck(rolePosition(state), state.turn, options(state))
}

export function applyJieqiMove(state, move) {
  const piece = state.pieces[move.from]
  if (!piece || piece.color !== state.turn || !jieqiLegalMoves(state).some(m => m.from === move.from && m.to === move.to))
    throw new Error('Nước đi không hợp lệ.')
  const captured = state.pieces[move.to]
  const moved = { ...piece, revealed: true, role: piece.identity }
  const pieces = state.pieces.slice()
  pieces[move.to] = moved
  pieces[move.from] = null
  return {
    state: { pieces, turn: piece.color === RED ? BLACK : RED,
      halfmove: captured ? 0 : state.halfmove + 1,
      fullmove: state.fullmove + (piece.color === BLACK ? 1 : 0) },
    moved, captured
  }
}

export function jieqiOutcome(state) {
  if (!jieqiLegalMoves(state).length)
    return { winner: state.turn === RED ? BLACK : RED, reason: jieqiInCheck(state) ? 'CHECKMATE' : 'STALEMATE' }
  if (state.halfmove >= DRAW_HALFMOVES) return { winner: 'DRAW', reason: 'NO_CAPTURE_120' }
  // Revealed advisors and elephants can attack across the whole board in jieqi.
  if (state.pieces.every(piece => !piece || piece.role === 'K')) return { winner: 'DRAW', reason: 'INSUFFICIENT' }
  return { winner: null, reason: null }
}

// Observer's belief pool, including captured dark pieces they were not allowed to see.
// Never derive this from the actual identities still on the board.
export function jieqiFen(state, captures, viewer) {
  const pools = { r: [...identities], b: [...identities] }
  const remove = (color, type) => {
    const index = pools[color].indexOf(type)
    if (index < 0) throw new Error('Thông tin bộ quân không nhất quán.')
    pools[color].splice(index, 1)
  }
  for (const piece of state.pieces) if (piece?.revealed && piece.role !== 'K') remove(piece.color, piece.role)
  for (const capture of captures) {
    if (capture.revealed || capture.by === viewer) remove(capture.color, capture.identity)
  }
  const rows = []
  for (let rank = 9; rank >= 0; rank--) {
    let row = '', empty = 0
    for (let file = 0; file < 9; file++) {
      const piece = state.pieces[rank * 9 + file]
      if (!piece) { empty++; continue }
      if (empty) { row += empty; empty = 0 }
      const type = piece.revealed ? piece.role : 'X'
      row += piece.color === RED ? type : type.toLowerCase()
    }
    if (empty) row += empty
    rows.push(row)
  }
  const pool = ['r', 'b'].map(color => ['R', 'A', 'C', 'P', 'N', 'B'].map(type => {
    const count = pools[color].filter(piece => piece === type).length
    return count ? (color === RED ? type : type.toLowerCase()) + count : ''
  }).join('')).join('') || '-'
  return `${rows.join('/')} ${state.turn === RED ? 'w' : 'b'} ${pool} ${state.halfmove} ${state.fullmove}`
}

export function pieceAt(state, square) { return state.pieces[typeof square === 'string' ? squareIndex(square) : square] }
