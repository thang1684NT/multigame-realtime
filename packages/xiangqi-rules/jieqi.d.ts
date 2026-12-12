import type { Color, PieceType, Move, Position, Outcome } from './index.js'
export type Piece = { color: Color; role: PieceType; identity: PieceType; revealed: boolean }
export type PublicPiece = Omit<Piece, 'identity'> & { identity: PieceType | null }
export type JieqiState = { pieces: Array<Piece | null>; turn: Color; halfmove: number; fullmove: number }
export type Capture = Piece & { by: Color }
export function createJieqiState(decks: Record<Color, PieceType[]>): JieqiState
export function publicJieqiPieces(state: Pick<JieqiState, 'pieces'>): Array<PublicPiece | null>
export function rolePosition(state: JieqiState): Position
export function jieqiLegalMoves(state: Omit<JieqiState, 'pieces'> & { pieces: Array<PublicPiece | null> }, color?: Color): Move[]
export function jieqiInCheck(state: JieqiState): boolean
export function applyJieqiMove(state: JieqiState, move: Move): { state: JieqiState; moved: Piece; captured: Piece | null }
export function jieqiOutcome(state: JieqiState): Outcome
export function jieqiFen(state: JieqiState, captures: Capture[], viewer: Color): string
export function pieceAt(state: JieqiState, square: string | number): Piece | null
