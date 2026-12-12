import { randomInt } from 'node:crypto'
import type { XiangqiState, XiangqiVariant, XiangqiColor, XiangqiPieceType } from '@multigame/contracts/xiangqi'
import { parseFen, XIANGQI_START_FEN, codeType, legalMoves, makeMove, outcome, inCheck, formatFen, squareIndex, squareName } from '@multigame/xiangqi-rules'
import { createJieqiState, publicJieqiPieces, rolePosition, applyJieqiMove, jieqiOutcome, jieqiInCheck, jieqiLegalMoves, jieqiFen, type JieqiState, type Capture } from '@multigame/xiangqi-rules/jieqi'

export type XiangqiVault = { position: JieqiState; captures: Capture[]; keys: string[] }
const deck: XiangqiPieceType[] = ['R', 'N', 'B', 'A', 'A', 'B', 'N', 'R', 'C', 'C', 'P', 'P', 'P', 'P', 'P']
function shuffle() {
  const items = [...deck]
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}
function key(position: JieqiState) { return JSON.stringify([position.turn, publicJieqiPieces(position)]) }

export function startXiangqi(players: XiangqiState['players'], variant: XiangqiVariant = 'OPEN', seconds = 1200, increment = 0, turnSeconds = 60, startsAt = Date.now()) {
  const position: JieqiState = variant === 'HIDDEN' ? createJieqiState({ r: shuffle(), b: shuffle() }) : {
    pieces: [...parseFen(XIANGQI_START_FEN).board].map(value => value ? {
      color: value > 0 ? 'r' : 'b', role: codeType(Math.abs(value)), identity: codeType(Math.abs(value)), revealed: true
    } : null), turn: 'r', halfmove: 0, fullmove: 1
  }
  const vault: XiangqiVault = { position, captures: [], keys: [key(position)] }
  const state: XiangqiState = {
    variant, board: publicJieqiPieces(position), moves: [], captures: [], turn: 'r', check: false,
    winner: null, reason: null, players: {
      r: { socketId: players.r.socketId, nickname: players.r.nickname },
      b: { socketId: players.b.socketId, nickname: players.b.nickname }
    },
    remaining: { r: seconds < 0 ? -1 : seconds * 1000, b: seconds < 0 ? -1 : seconds * 1000 },
    incrementMs: seconds < 0 ? 0 : increment * 1000, turnSeconds, turnDeadlineAt: turnSeconds > 0 ? startsAt + turnSeconds * 1000 : undefined,
    startsAt, lastTick: startsAt, drawOffer: null
  }
  return { state, vault }
}

export function tickXiangqi(state: XiangqiState, now = Date.now()) {
  if (state.winner || now < state.startsAt) return
  const side = state.turn
  const totalDeadline = state.remaining[side] < 0 ? Infinity : state.lastTick + state.remaining[side]
  const turnDeadline = state.turnDeadlineAt ?? Infinity
  const deadline = Math.min(totalDeadline, turnDeadline)
  if (state.remaining[side] >= 0)
    state.remaining[side] = Math.max(0, state.remaining[side] - Math.max(0, Math.min(now, deadline) - state.lastTick))
  state.lastTick = Math.max(state.lastTick, now)
  if (now >= deadline) {
    state.winner = side === 'r' ? 'b' : 'r'
    state.reason = totalDeadline <= turnDeadline ? 'TIMEOUT' : 'TURN_TIMEOUT'
  }
}

export function moveXiangqi(state: XiangqiState, vault: XiangqiVault, actor: string, from: string, to: string, now = Date.now()) {
  if (state.winner) throw new Error('Ván cờ tướng đã kết thúc.')
  if (state.players[state.turn].socketId !== actor) throw new Error('Chưa đến lượt của bạn.')
  if (now < state.startsAt) throw new Error('Đang đếm ngược. Sẵn sàng nhé!')
  tickXiangqi(state, now)
  if (state.winner) return false
  if (state.moves.length >= 10000) throw new Error('Ván đấu đã đạt giới hạn nước đi.')
  const move = { from: squareIndex(from), to: squareIndex(to) }
  const side = state.turn
  let position: JieqiState
  const captured = vault.position.pieces[move.to]
  if (state.variant === 'HIDDEN') position = applyJieqiMove(vault.position, move).state
  else {
    const source = rolePosition(vault.position)
    if (!legalMoves(source).some(m => m.from === move.from && m.to === move.to)) throw new Error('Nước đi không hợp lệ.')
    const next = makeMove(source, move).position
    const pieces = vault.position.pieces.slice()
    pieces[move.to] = pieces[move.from]; pieces[move.from] = null
    position = { pieces, turn: next.turn, halfmove: next.halfmove, fullmove: next.fullmove }
  }
  if (captured) {
    vault.captures.push({ ...captured, by: side })
    state.captures.push({ by: side, color: captured.color, identity: captured.revealed ? captured.identity : null, revealed: captured.revealed })
  }
  vault.position = position
  vault.keys.push(key(position))
  if (vault.keys.length > 121) vault.keys.shift()
  state.board = publicJieqiPieces(position)
  state.moves.push({ from, to, piece: { ...state.board[move.to]! } })
  state.turn = position.turn
  state.drawOffer = null
  if (state.remaining[side] >= 0) state.remaining[side] += state.incrementMs
  state.lastTick = now
  state.turnDeadlineAt = state.turnSeconds > 0 ? now + state.turnSeconds * 1000 : undefined
  state.check = state.variant === 'HIDDEN' ? jieqiInCheck(position) : inCheck(rolePosition(position))
  const result = state.variant === 'HIDDEN' ? jieqiOutcome(position) : outcome(rolePosition(position))
  state.winner = result.winner; state.reason = result.reason
  if (!state.winner && vault.keys.filter(value => value === key(position)).length >= 3) {
    state.winner = 'DRAW'; state.reason = 'REPETITION'
  }
  return true
}

export function xiangqiView(state: XiangqiState, vault: XiangqiVault | undefined, viewerSocketId: string): XiangqiState {
  const side = (['r', 'b'] as const).find(color => state.players[color].socketId === viewerSocketId)
  return { ...state, captures: state.captures.map((capture, index) => ({ ...capture,
    identity: capture.revealed || (side && side === capture.by) ? vault?.captures[index]?.identity ?? capture.identity : null
  })) }
}

export function xiangqiBotPosition(state: XiangqiState, vault: XiangqiVault) {
  const moves = state.variant === 'HIDDEN' ? jieqiLegalMoves(vault.position) : legalMoves(rolePosition(vault.position))
  return {
    fen: state.variant === 'HIDDEN' ? jieqiFen(vault.position, vault.captures, state.turn) : formatFen(rolePosition(vault.position)),
    legal: moves.map(move => squareName(move.from) + squareName(move.to))
  }
}
export function xiangqiSide(state: XiangqiState, actor: string): XiangqiColor {
  const side = (['r', 'b'] as const).find(color => state.players[color].socketId === actor)
  if (!side) throw new Error('Khán giả không được thực hiện thao tác này.')
  return side
}
