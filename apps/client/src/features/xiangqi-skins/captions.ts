import { XIANGQI_PIECE_NAMES, type XiangqiPieceType } from '@multigame/contracts/xiangqi'

export function captureCaption(role: XiangqiPieceType | null | undefined) {
  return role ? `Ăn ${XIANGQI_PIECE_NAMES[role]}` : 'Ăn Quân Úp'
}
export function checkCaption() {
  return 'Chiếu Tướng'
}
export function mateCaption() {
  return 'Chiếu Hết'
}
