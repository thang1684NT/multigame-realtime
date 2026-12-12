import { describe, expect, it } from 'vitest'
import { parseFen, formatFen, XIANGQI_START_FEN, legalMoves, makeMove, perft, squareIndex, squareName, inCheck, outcome } from '@multigame/xiangqi-rules'
import { createJieqiState, publicJieqiPieces, jieqiLegalMoves, applyJieqiMove, jieqiInCheck, jieqiFen, type JieqiState, type Piece, type Capture } from '@multigame/xiangqi-rules/jieqi'
import { startXiangqi, moveXiangqi, tickXiangqi, xiangqiView } from '../../game-engines/xiangqi/xiangqi.engine.js'
import { LobbyStore, serializeRoomForSocket } from '../../modules/rooms/services/room.service.js'
import { xiangqiRank } from '@multigame/contracts/xiangqi'

const players = { r: { socketId: 'red', nickname: 'Đỏ' }, b: { socketId: 'black', nickname: 'Đen' } }
const deck = ['R', 'N', 'B', 'A', 'A', 'B', 'N', 'R', 'C', 'C', 'P', 'P', 'P', 'P', 'P'] as const
const names = (moves: Array<{ from: number; to: number }>) => moves.map(move => squareName(move.from) + squareName(move.to))
const move = (from: string, to: string) => ({ from: squareIndex(from), to: squareIndex(to) })
function sparse(pieces: Record<string, Piece>, turn: 'r' | 'b' = 'r'): JieqiState {
  const state: JieqiState = { pieces: Array(90).fill(null), turn, halfmove: 0, fullmove: 1 }
  state.pieces[squareIndex('e0')] = { color: 'r', role: 'K', identity: 'K', revealed: true }
  state.pieces[squareIndex('e9')] = { color: 'b', role: 'K', identity: 'K', revealed: true }
  state.pieces[squareIndex('e5')] = { color: 'r', role: 'P', identity: 'P', revealed: true }
  for (const [square, piece] of Object.entries(pieces)) state.pieces[squareIndex(square)] = piece
  return state
}

describe('Xiangqi geometry and clocks', () => {
  it('round trips engine FEN and matches independently known starting perft counts', () => {
    const initial = parseFen(XIANGQI_START_FEN)
    expect(formatFen(initial)).toBe(XIANGQI_START_FEN)
    expect([1, 2, 3].map(depth => perft(initial, depth))).toEqual([44, 1920, 79666])
    for (const fen of ['', '9/9 w', XIANGQI_START_FEN.replace(' - - ', ' K - '), XIANGQI_START_FEN.replace(' 0 1', ' 1.5 1'), XIANGQI_START_FEN.replace('K', 'R')])
      expect(() => parseFen(fen)).toThrow()
  })
  it('enforces horse legs, elephant eyes, river, cannon screens, palace and facing generals', () => {
    const initial = parseFen(XIANGQI_START_FEN)
    expect(names(legalMoves(initial))).toContain('b0c2')
    initial.board[squareIndex('b1')] = 7
    expect(names(legalMoves(initial))).not.toContain('b0c2')
    initial.board[squareIndex('b1')] = 0
    expect(names(legalMoves(initial))).toContain('c0e2')
    initial.board[squareIndex('d1')] = 7
    expect(names(legalMoves(initial))).not.toContain('c0e2')
    const position = parseFen('4k4/9/9/9/4P4/2B6/9/9/9/4K4 w - - 0 1')
    expect(names(legalMoves(position))).not.toContain('c4a6')
    const cannon = parseFen('4k4/9/9/9/4P4/9/9/r8/P8/C3K4 w - - 0 1')
    expect(names(legalMoves(cannon))).toContain('a0a2')
    cannon.board[squareIndex('a1')] = 0
    expect(names(legalMoves(cannon))).not.toContain('a0a2')
  })
  it('treats stalemate as loss and counts every non-capture ply, including pawn moves', () => {
    const position = parseFen('4k4/9/9/9/4P4/9/9/9/9/4K4 w - - 119 1')
    const next = makeMove(position, move('e5', 'e6')).position
    expect(next.halfmove).toBe(120)
    expect(outcome(next)).toMatchObject({ winner: 'DRAW', reason: 'NO_CAPTURE_120' })
    const stalemate = parseFen('4k4/3R1R3/4P4/9/9/9/9/9/9/4K4 b - - 0 1')
    expect(inCheck(stalemate)).toBe(false)
    expect(outcome(stalemate)).toMatchObject({ winner: 'r', reason: 'STALEMATE' })
    const facing = parseFen('4k4/9/9/9/4R4/9/9/9/9/4K4 w - - 0 1')
    expect(names(legalMoves(facing))).not.toContain('e5f5')
    expect(outcome(parseFen('4k4/9/9/9/9/4A4/9/9/9/3K5 w - - 0 1')).reason).toBe('INSUFFICIENT')
  })
  it('uses both authoritative deadlines and rejects late moves without applying them', () => {
    const { state, vault } = startXiangqi(players, 'OPEN', 1200, 0, 60, 1000)
    expect(() => moveXiangqi(state, vault, 'black', 'a9', 'a8', 1001)).toThrow(/lượt/)
    expect(() => moveXiangqi(state, vault, 'red', 'a0', 'a1', 999)).toThrow(/đếm ngược/)
    tickXiangqi(state, 60999)
    expect(state.winner).toBeNull()
    expect(moveXiangqi(state, vault, 'red', 'a0', 'a1', 61000)).toBe(false)
    expect(state).toMatchObject({ winner: 'b', reason: 'TURN_TIMEOUT', moves: [] })
    const total = startXiangqi(players, 'OPEN', 20, 0, 60, 1000).state
    tickXiangqi(total, 21000)
    expect(total).toMatchObject({ winner: 'b', reason: 'TIMEOUT' })
  })
  it('draws the third occurrence of a position and respects rank boundaries', () => {
    const { state, vault } = startXiangqi(players, 'OPEN', 1200, 0, 60, 1000)
    const cycle = [['red', 'b0', 'c2'], ['black', 'b9', 'c7'], ['red', 'c2', 'b0'], ['black', 'c7', 'b9']]
    for (let i = 0; i < 8; i++) moveXiangqi(state, vault, cycle[i % 4][0], cycle[i % 4][1], cycle[i % 4][2], 2000 + i * 1000)
    expect(state).toMatchObject({ winner: 'DRAW', reason: 'REPETITION' })
    expect([799, 800, 999, 1000, 1200, 1400, 1600, 1800, 2000, 2199, 2200].map(elo => xiangqiRank(elo).label))
      .toEqual(['Tân Thủ', 'Tập Sự', 'Tập Sự', 'Cao Thủ', 'Tinh Anh', 'Kiện Tướng', 'Đại Sư', 'Đặc Cấp Đại Sư', 'Kỳ Tôn', 'Kỳ Tôn', 'Kỳ Vương'])
  })
})

describe('Jieqi hidden information', () => {
  it('starts with only generals open, moves by the cover role, reveals and never mutates the source', () => {
    const state = createJieqiState({ r: [...deck], b: [...deck] })
    expect(publicJieqiPieces(state).filter(piece => piece?.identity)).toHaveLength(2)
    expect(jieqiLegalMoves(state)).toHaveLength(44)
    const original = structuredClone(state)
    state.pieces[squareIndex('a0')]!.identity = 'N'
    state.pieces[squareIndex('a1')] = { color: 'b', role: 'P', identity: 'C', revealed: false }
    const beforeCapture = structuredClone(state)
    const next = applyJieqiMove(state, move('a0', 'a1'))
    expect(next.moved).toMatchObject({ role: 'N', identity: 'N', revealed: true })
    expect(next.state.halfmove).toBe(0)
    expect(state).toEqual(beforeCapture)
    expect(original.pieces[squareIndex('a0')]?.revealed).toBe(false)
  })
  it('lets revealed advisors roam and elephants cross the river while covers keep their geometry', () => {
    const advisor: Piece = { color: 'r', role: 'A', identity: 'A', revealed: true }
    const state = sparse({ c3: advisor, c4: { ...advisor, role: 'B', identity: 'B' } })
    expect(names(jieqiLegalMoves(state))).toContain('c3b2')
    expect(names(jieqiLegalMoves(state))).toContain('c4a6')
    state.pieces[squareIndex('c4')]!.revealed = false
    expect(names(jieqiLegalMoves(state))).not.toContain('c4a6')
    const checked = sparse({ d1: { color: 'b', role: 'A', identity: 'A', revealed: true } })
    expect(jieqiInCheck(checked)).toBe(true)
    checked.pieces[squareIndex('d1')]!.revealed = false
    expect(jieqiInCheck(checked)).toBe(false)
  })
  it('keeps unknown captured identities in the observer pool and private to the capturer', () => {
    const { state, vault } = startXiangqi(players, 'HIDDEN', 1200, 0, 60, 1000)
    const hidden = vault.position.pieces[squareIndex('a9')]!
    const capture: Capture = { ...hidden, by: 'r' }
    vault.position.pieces[squareIndex('a9')] = null
    vault.captures.push(capture)
    state.captures.push({ by: 'r', color: 'b', identity: null, revealed: false })
    const red = jieqiFen(vault.position, vault.captures, 'r').split(' ')[2]
    const black = jieqiFen(vault.position, vault.captures, 'b').split(' ')[2]
    const count = (pool: string) => [...pool.matchAll(/[a-zA-Z](\d+)/g)].reduce((sum, match) => sum + Number(match[1]), 0)
    expect(count(black) - count(red)).toBe(1)
    expect(xiangqiView(state, vault, 'red').captures[0].identity).toBe(hidden.identity)
    expect(xiangqiView(state, vault, 'black').captures[0].identity).toBeNull()
    expect(xiangqiView(state, vault, 'spectator').captures[0].identity).toBeNull()
    expect(state.captures[0].identity).toBeNull()
  })
  it('preserves a private capture through snapshot import and reconnect without leaking a vault', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ game: 'XIANGQI', socketId: 'red', nickname: 'Đỏ', name: 'Privacy', visibility: 'PUBLIC', settings: { xiangqiVariant: 'HIDDEN' } })
    store.joinRoom({ code: room.code, socketId: 'black', nickname: 'Đen' })
    store.startGame({ socketId: 'red', code: room.code })
    const capturer = room.xiangqiState!.players.r.socketId, opponent = room.xiangqiState!.players.b.socketId
    const saved = structuredClone(store.exportState()), vault = saved[0].xiangqiVault!
    const captured = vault.position.pieces[squareIndex('a9')]!
    vault.captures.push({ ...captured, by: 'r' })
    vault.position.pieces[squareIndex('a9')] = null
    saved[0].xiangqiState!.captures.push({ by: 'r', color: 'b', identity: null, revealed: false })
    const restored = new LobbyStore()
    restored.importState(saved)
    const reconnected = restored.reconnect(capturer, 'capturer-new')!
    expect(serializeRoomForSocket(reconnected, 'capturer-new').xiangqiState!.captures[0].identity).toBe(captured.identity)
    expect(serializeRoomForSocket(reconnected, opponent).xiangqiState!.captures[0].identity).toBeNull()
    expect(serializeRoomForSocket(reconnected, 'spectator')).not.toHaveProperty('xiangqiVault')
    expect(restored.xiangqiBotPosition(reconnected).fen).toMatch(/^[a-zA-Z0-9/ -]+$/)
  })
})
