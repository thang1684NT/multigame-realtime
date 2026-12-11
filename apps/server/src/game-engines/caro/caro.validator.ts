import { CARO_BOARD_SIZE } from './caro.types.js'
export function inBounds(row: number, col: number): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    row < CARO_BOARD_SIZE &&
    col >= 0 &&
    col < CARO_BOARD_SIZE
  )
}


