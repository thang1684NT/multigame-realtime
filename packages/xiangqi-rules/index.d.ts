export type Color = 'r' | 'b'
export type PieceType = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P'
export type Move = { from: number; to: number }
export type Position = { board: Int8Array; turn: Color; halfmove: number; fullmove: number }
export type RuleOptions = { freeAdvisors?: boolean[]; freeElephants?: boolean[] }
export type Outcome = { winner: Color | 'DRAW' | null; reason: string | null }
export const XIANGQI_FILES: 9
export const XIANGQI_RANKS: 10
export const XIANGQI_START_FEN: string
export const RED: 'r'
export const BLACK: 'b'
export const KING: 'K'
export const ADVISOR: 'A'
export const ELEPHANT: 'B'
export const HORSE: 'N'
export const ROOK: 'R'
export const CANNON: 'C'
export const PAWN: 'P'
export const DRAW_HALFMOVES: 120
export function indexOf(file: number, rank: number): number
export function fileOf(index: number): number
export function rankOf(index: number): number
export function squareName(index: number): string
export function squareIndex(name: string): number
export function typeOfIndex(code: number): PieceType | null
export function typeCode(type: PieceType): number
export function codeType(code: number): PieceType
export function isRed(value: number): boolean
export function colorOf(value: number): Color | null
export function parseFen(fen: string): Position
export function formatFen(position: Position): string
export function positionKey(position: Position): string
export function kingSquare(board: Int8Array, color: Color): number
export function pseudoMoves(board: Int8Array, color?: Color, options?: RuleOptions): Move[]
export function isAttacked(board: Int8Array, target: number, by: Color, options?: RuleOptions): boolean
export function inCheck(position: Position, color?: Color, options?: RuleOptions): boolean
export function applyMoveToBoard(board: Int8Array, move: Move): number
export function legalMoves(position: Position, color?: Color, options?: RuleOptions): Move[]
export function makeMove(position: Position, move: Move): { position: Position; piece: number; captured: number }
export function isInsufficientMaterial(board: Int8Array): boolean
export function outcome(position: Position): Outcome
export function perft(position: Position, depth: number): number
export function boardToAscii(board: Int8Array): string
