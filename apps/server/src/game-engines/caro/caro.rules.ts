import type { Stone, Coord } from './caro.types.js'
import { CARO_WIN_LENGTH } from './caro.types.js'
import { inBounds } from './caro.validator.js'
const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
]

export function findWinningLine(
  board: Array<Array<Stone | null>>,
  originRow: number,
  originCol: number,
  mark: Stone
): Coord[] | null {
  for (const [dRow, dCol] of DIRECTIONS) {
    let startRow = originRow
    let startCol = originCol
    while (
      inBounds(startRow - dRow, startCol - dCol) &&
      board[startRow - dRow]?.[startCol - dCol] === mark
    ) {
      startRow -= dRow
      startCol -= dCol
    }

    const line: Coord[] = []
    let cursorRow = startRow
    let cursorCol = startCol
    while (inBounds(cursorRow, cursorCol) && board[cursorRow]?.[cursorCol] === mark) {
      line.push({ row: cursorRow, col: cursorCol })
      cursorRow += dRow
      cursorCol += dCol
    }

    if (line.length >= CARO_WIN_LENGTH) {
      return line.slice(0, CARO_WIN_LENGTH)
    }
  }
  return null
}


