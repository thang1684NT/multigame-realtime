/**
 * Luật cờ tướng (xiangqi) 9 cột × 10 hàng.
 *
 * - Toạ độ ICCS `a0`..`i9` (a = cột trái nhất theo hướng Đỏ), trùng với Pikafish/AB-JChess.
 * - FEN chuẩn cờ tướng: hàng trên cùng (hàng 9, Đen) xuống hàng 0 (Đỏ).
 * - `r`/`w` đều được hiểu là Đỏ khi đọc FEN; khi ghi FEN luôn dùng `w`/`b`.
 */

export const XIANGQI_FILES = 9
export const XIANGQI_RANKS = 10
export const XIANGQI_START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'

export const RED = 'r'
export const BLACK = 'b'

export const KING = 'K'
export const ADVISOR = 'A'
export const ELEPHANT = 'B'
export const HORSE = 'N'
export const ROOK = 'R'
export const CANNON = 'C'
export const PAWN = 'P'

const K = 1
const A = 2
const B = 3
const N = 4
const R = 5
const C = 6
const P = 7

const TYPE_CODE = { K, A, B, N, R, C, P }
const CODE_TYPE = { 1: KING, 2: ADVISOR, 3: ELEPHANT, 4: HORSE, 5: ROOK, 6: CANNON, 7: PAWN }

const ORTHO = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0]
]
const DIAG = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
]
const HORSE_DELTAS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2]
]

export function indexOf(file, rank) {
  return rank * XIANGQI_FILES + file
}

export function fileOf(index) {
  return index % XIANGQI_FILES
}

export function rankOf(index) {
  return Math.floor(index / XIANGQI_FILES)
}

export function squareName(index) {
  return 'abcdefghi'[fileOf(index)] + String(rankOf(index))
}

export function squareIndex(name) {
  if (typeof name !== 'string' || !/^[a-i][0-9]$/.test(name)) throw new Error(`Ô không hợp lệ: ${String(name)}`)
  return indexOf(name.charCodeAt(0) - 97, Number(name[1]))
}

export function typeOfIndex(index) {
  return CODE_TYPE[Math.abs(index)] ?? null
}

export function typeCode(type) {
  return TYPE_CODE[type] ?? 0
}

export function codeType(code) {
  return CODE_TYPE[code] ?? null
}

export function isRed(value) {
  return value > 0
}

export function colorOf(value) {
  return value > 0 ? RED : value < 0 ? BLACK : null
}

function inBoard(file, rank) {
  return file >= 0 && file < XIANGQI_FILES && rank >= 0 && rank < XIANGQI_RANKS
}

function at(board, file, rank) {
  return inBoard(file, rank) ? board[indexOf(file, rank)] : 0
}

function inPalace(color, file, rank) {
  if (file < 3 || file > 5) return false
  return color === RED ? rank >= 0 && rank <= 2 : rank >= 7 && rank <= 9
}

function onOwnSide(color, rank) {
  return color === RED ? rank <= 4 : rank >= 5
}

/** Đọc FEN cờ tướng. Ném lỗi khi FEN sai để không bao giờ tạo bàn rỗng âm thầm. */
export function parseFen(fen) {
  if (typeof fen !== 'string' || !fen.trim()) throw new Error('FEN phải là chuỗi khác rỗng.')
  const fields = fen.trim().split(/\s+/)
  if (fields.length !== 6) throw new Error('FEN phải có đúng 6 trường.')
  if (fields[2] !== '-' || fields[3] !== '-') throw new Error('Cờ tướng không có nhập thành hoặc bắt tốt qua đường.')
  // FEN cờ tướng có 6 trường: bàn, lượt, cờ nhập thành (-), bắt tốt qua đường (-), halfmove, fullmove.
  const [placement, turnField] = fields
  const halfField = fields[4]
  const fullField = fields[5]
  const rows = placement.split('/')
  if (rows.length !== XIANGQI_RANKS) throw new Error('FEN phải có đúng 10 hàng.')

  const board = new Int8Array(XIANGQI_FILES * XIANGQI_RANKS)
  rows.forEach((row, rowIndex) => {
    const rank = XIANGQI_RANKS - 1 - rowIndex
    let file = 0
    for (const raw of row) {
      if (raw >= '1' && raw <= '9') {
        file += Number(raw)
        if (file > XIANGQI_FILES) throw new Error('Hàng FEN vượt quá 9 cột.')
        continue
      }
      const upper = raw.toUpperCase()
      const code = TYPE_CODE[upper]
      if (!code) throw new Error(`Ký tự FEN không hợp lệ: ${raw}`)
      if (file >= XIANGQI_FILES) throw new Error('Hàng FEN vượt quá 9 cột.')
      board[indexOf(file, rank)] = raw === upper ? code : -code
      file += 1
    }
    if (file !== XIANGQI_FILES) throw new Error('Hàng FEN phải đủ 9 cột.')
  })

  const normalizedTurn = turnField.toLowerCase()
  if (!['w', 'r', 'b'].includes(normalizedTurn)) throw new Error('Lượt đi trong FEN phải là w/r/b.')
  for (const king of [K, -K]) {
    if (board.filter(value => value === king).length !== 1) throw new Error('Mỗi bên phải có đúng một tướng.')
    const square = board.indexOf(king)
    if (!inPalace(king > 0 ? RED : BLACK, fileOf(square), rankOf(square))) throw new Error('Tướng phải ở trong cung.')
  }
  const halfmove = halfField === undefined ? 0 : Number(halfField)
  const fullmove = fullField === undefined ? 1 : Number(fullField)
  if (!/^\d+$/.test(halfField) || !Number.isSafeInteger(halfmove) || halfmove < 0) throw new Error('Số nước không ăn quân trong FEN không hợp lệ.')
  if (!/^\d+$/.test(fullField) || !Number.isSafeInteger(fullmove) || fullmove < 1) throw new Error('Số hiệp trong FEN không hợp lệ.')

  return { board, turn: normalizedTurn === 'b' ? BLACK : RED, halfmove, fullmove }
}

export function formatFen(position) {
  const rows = []
  for (let rank = XIANGQI_RANKS - 1; rank >= 0; rank -= 1) {
    let row = ''
    let empty = 0
    for (let file = 0; file < XIANGQI_FILES; file += 1) {
      const value = position.board[indexOf(file, rank)]
      if (value === 0) {
        empty += 1
        continue
      }
      if (empty) {
        row += String(empty)
        empty = 0
      }
      const letter = CODE_TYPE[Math.abs(value)]
      row += value > 0 ? letter : letter.toLowerCase()
    }
    if (empty) row += String(empty)
    rows.push(row)
  }
  return `${rows.join('/')} ${position.turn === RED ? 'w' : 'b'} - - ${position.halfmove ?? 0} ${position.fullmove ?? 1}`
}

export function positionKey(position) {
  return `${formatFen({ ...position, halfmove: 0, fullmove: 1 })}`
}

export function kingSquare(board, color) {
  const wanted = color === RED ? K : -K
  for (let index = 0; index < board.length; index += 1) if (board[index] === wanted) return index
  return -1
}

function push(board, moves, from, file, rank) {
  if (!inBoard(file, rank)) return
  const to = indexOf(file, rank)
  const target = board[to]
  if (Math.abs(target) === K) return
  if (target !== 0 && Math.sign(target) === Math.sign(board[from])) return
  moves.push({ from, to })
}

function slide(board, moves, from, file, rank, directions) {
  const sign = Math.sign(board[from])
  for (const [df, dr] of directions) {
    let f = file + df
    let r = rank + dr
    while (inBoard(f, r)) {
      const to = indexOf(f, r)
      const target = board[to]
      if (target === 0) {
        moves.push({ from, to })
      } else {
        if (Math.sign(target) !== sign && Math.abs(target) !== K) moves.push({ from, to })
        break
      }
      f += df
      r += dr
    }
  }
}

function cannonMoves(board, moves, from, file, rank) {
  const sign = Math.sign(board[from])
  for (const [df, dr] of ORTHO) {
    let f = file + df
    let r = rank + dr
    let screen = false
    while (inBoard(f, r)) {
      const to = indexOf(f, r)
      const target = board[to]
      if (!screen) {
        if (target === 0) moves.push({ from, to })
        else screen = true
      } else if (target !== 0) {
        if (Math.sign(target) !== sign && Math.abs(target) !== K) moves.push({ from, to })
        break
      }
      f += df
      r += dr
    }
  }
}

function pieceMoves(board, moves, from, options = {}) {
  const value = board[from]
  const color = value > 0 ? RED : BLACK
  const type = Math.abs(value)
  const file = fileOf(from)
  const rank = rankOf(from)

  switch (type) {
    case R:
      slide(board, moves, from, file, rank, ORTHO)
      break
    case C:
      cannonMoves(board, moves, from, file, rank)
      break
    case N:
      for (const [df, dr] of HORSE_DELTAS) {
        const legFile = file + (Math.abs(df) === 2 ? df / 2 : 0)
        const legRank = rank + (Math.abs(dr) === 2 ? dr / 2 : 0)
        if (at(board, legFile, legRank) !== 0) continue
        push(board, moves, from, file + df, rank + dr)
      }
      break
    case B:
      for (const [df, dr] of DIAG) {
        const eyeFile = file + df
        const eyeRank = rank + dr
        if (at(board, eyeFile, eyeRank) !== 0) continue
        const targetRank = rank + dr * 2
        if (!options.freeElephants?.[from] && !onOwnSide(color, targetRank)) continue
        push(board, moves, from, file + df * 2, rank + dr * 2)
      }
      break
    case A:
      for (const [df, dr] of DIAG) {
        const targetRank = rank + dr
        if (!options.freeAdvisors?.[from] && !inPalace(color, file + df, targetRank)) continue
        push(board, moves, from, file + df, rank + dr)
      }
      break
    case K:
      for (const [df, dr] of ORTHO) {
        const targetRank = rank + dr
        if (!inPalace(color, file + df, targetRank)) continue
        push(board, moves, from, file + df, rank + dr)
      }
      break
    case P: {
      const forward = color === RED ? 1 : -1
      push(board, moves, from, file, rank + forward)
      if (!onOwnSide(color, rank)) {
        push(board, moves, from, file - 1, rank)
        push(board, moves, from, file + 1, rank)
      }
      break
    }
    default:
      break
  }
}

/** Sinh nước đi giả định (chưa lọc tự chiếu). */
export function pseudoMoves(board, color = RED, options = {}) {
  const moves = []
  for (let index = 0; index < board.length; index += 1) {
    const value = board[index]
    if (value === 0) continue
    if (color === RED ? value < 0 : value > 0) continue
    pieceMoves(board, moves, index, options)
  }
  return moves
}

/**
 * Ô `target` có bị quân phe `by` tấn công không.
 * Xử lý cả luật "tướng không được đối mặt" trên cùng cột.
 */
export function isAttacked(board, target, by, options = {}) {
  if (target < 0) return true
  const sign = by === RED ? 1 : -1
  const tf = fileOf(target)
  const tr = rankOf(target)

  const front = indexOf(tf, tr - sign)
  if (tr - sign >= 0 && tr - sign < XIANGQI_RANKS && board[front] === sign * P) return true
  for (const df of [-1, 1]) {
    const f = tf + df
    if (!inBoard(f, tr)) continue
    const index = indexOf(f, tr)
    if (board[index] !== sign * P) continue
    if (by === RED ? tr >= 5 : tr <= 4) return true
  }

  for (const [df, dr] of ORTHO) {
    const f = tf + df
    const r = tr + dr
    if (!inBoard(f, r)) continue
    if (board[indexOf(f, r)] === sign * K) return true
  }

  for (const [df, dr] of ORTHO) {
    let f = tf + df
    let r = tr + dr
    let blockers = 0
    while (inBoard(f, r)) {
      const value = board[indexOf(f, r)]
      if (value !== 0) {
        if (blockers === 0) {
          const type = Math.abs(value)
          const sameSide = Math.sign(value) === sign
          if (sameSide && type === R) return true
          if (sameSide && type === K && df === 0) return true
          blockers = 1
        } else {
          if (Math.sign(value) === sign && Math.abs(value) === C) return true
          break
        }
      }
      f += df
      r += dr
    }
  }

  for (const [df, dr] of DIAG) {
    const af = tf + df
    const ar = tr + dr
    if (!inBoard(af, ar)) continue
    if (board[indexOf(af, ar)] !== sign * A) continue
    if (options.freeAdvisors?.[indexOf(af, ar)] || inPalace(by, tf, tr)) return true
  }

  for (const [df, dr] of DIAG) {
    const af = tf + df * 2
    const ar = tr + dr * 2
    if (!inBoard(af, ar)) continue
    if (board[indexOf(af, ar)] !== sign * B) continue
    if (!options.freeElephants?.[indexOf(af, ar)] && !onOwnSide(by, tr)) continue
    if (at(board, tf + df, tr + dr) !== 0) continue
    return true
  }

  for (const [df, dr] of HORSE_DELTAS) {
    const af = tf + df
    const ar = tr + dr
    if (!inBoard(af, ar)) continue
    if (board[indexOf(af, ar)] !== sign * N) continue
    const legFile = af + (Math.abs(df) === 2 ? -df / 2 : 0)
    const legRank = ar + (Math.abs(dr) === 2 ? -dr / 2 : 0)
    if (at(board, legFile, legRank) !== 0) continue
    return true
  }

  return false
}

export function inCheck(position, color = position.turn, options = {}) {
  const king = kingSquare(position.board, color)
  if (king < 0) return true
  return isAttacked(position.board, king, color === RED ? BLACK : RED, options)
}

export function applyMoveToBoard(board, move) {
  const captured = board[move.to]
  board[move.to] = board[move.from]
  board[move.from] = 0
  return captured
}

export function legalMoves(position, color = position.turn, options = {}) {
  const opponent = color === RED ? BLACK : RED
  const moves = []
  for (const move of pseudoMoves(position.board, color, options)) {
    const board = position.board.slice()
    applyMoveToBoard(board, move)
    if (isAttacked(board, kingSquare(board, color), opponent, options)) continue
    moves.push(move)
  }
  return moves
}

export function makeMove(position, move) {
  const piece = position.board[move.from]
  if (!piece) throw new Error('Ô xuất phát không có quân.')
  const color = piece > 0 ? RED : BLACK
  const board = position.board.slice()
  const captured = applyMoveToBoard(board, move)
  const halfmove = captured !== 0 ? 0 : (position.halfmove ?? 0) + 1
  return {
    position: {
      board,
      turn: color === RED ? BLACK : RED,
      halfmove,
      fullmove: (position.fullmove ?? 1) + (color === BLACK ? 1 : 0)
    },
    piece,
    captured
  }
}

/** Hết quân tấn công ở cả hai bên thì không thể chiếu bí. */
export function isInsufficientMaterial(board) {
  for (const value of board) {
    const type = Math.abs(value)
    if (type === R || type === C || type === N || type === P) return false
  }
  return true
}

export const DRAW_HALFMOVES = 120

/**
 * Phán kết quả theo luật cờ tướng: hết nước đi (kể cả không bị chiếu) là thua.
 * Hòa do lặp thế cờ được xử lý ở tầng ván đấu vì cần lịch sử.
 */
export function outcome(position) {
  const moves = legalMoves(position)
  if (moves.length === 0) {
    return {
      winner: position.turn === RED ? BLACK : RED,
      reason: inCheck(position) ? 'CHECKMATE' : 'STALEMATE'
    }
  }
  if ((position.halfmove ?? 0) >= DRAW_HALFMOVES) return { winner: 'DRAW', reason: 'NO_CAPTURE_120' }
  if (isInsufficientMaterial(position.board)) return { winner: 'DRAW', reason: 'INSUFFICIENT' }
  return { winner: null, reason: null }
}

export function perft(position, depth) {
  if (depth <= 0) return 1
  const moves = legalMoves(position)
  if (depth === 1) return moves.length
  let total = 0
  for (const move of moves) total += perft(makeMove(position, move).position, depth - 1)
  return total
}

export function boardToAscii(board) {
  const rows = []
  for (let rank = XIANGQI_RANKS - 1; rank >= 0; rank -= 1) {
    let row = ''
    for (let file = 0; file < XIANGQI_FILES; file += 1) {
      const value = board[indexOf(file, rank)]
      const letter = value === 0 ? '.' : CODE_TYPE[Math.abs(value)]
      row += (value > 0 ? letter : letter.toLowerCase()) + ' '
    }
    rows.push(row.trimEnd())
  }
  return rows.join('\n')
}
