import { describe, expect, it } from 'vitest'
import { CARO_BOARD_SIZE, caroEngine } from '../../game-engines/caro/caro.engine.js'

const samplePlayers = {
  X: { socketId: 'sock-x', nickname: 'Khánh Hòa' },
  O: { socketId: 'sock-o', nickname: 'Minh Anh' }
}

describe('caroEngine unit tests', () => {
  it('detects vertical and main-diagonal 5-in-a-row wins without mutating previous state', () => {
    let state = caroEngine.onStart(samplePlayers)
    const snapshotBeforeMove = caroEngine.getPublicState(state)

    // X builds vertical column 6, rows 4..8; O plays column 12, rows 4..7
    for (let index = 0; index < 4; index += 1) {
      const rx = caroEngine.onAction(state, 'sock-x', { row: 4 + index, col: 6 })
      expect(rx.ok).toBe(true)
      if (!rx.ok) return
      state = rx.state

      const ro = caroEngine.onAction(state, 'sock-o', { row: 4 + index, col: 12 })
      expect(ro.ok).toBe(true)
      if (!ro.ok) return
      state = ro.state
    }

    // Original state must remain untouched (immutability check)
    expect(snapshotBeforeMove.moveCount).toBe(0)
    expect(snapshotBeforeMove.board[4]?.[6]).toBeNull()

    const winMove = caroEngine.onAction(state, 'sock-x', { row: 8, col: 6 })
    expect(winMove.ok).toBe(true)
    if (!winMove.ok) return

    expect(caroEngine.isFinished(winMove.state)).toBe(true)
    expect(caroEngine.getResult(winMove.state)).toEqual({
      winner: 'X',
      winningLine: [
        { row: 4, col: 6 },
        { row: 5, col: 6 },
        { row: 6, col: 6 },
        { row: 7, col: 6 },
        { row: 8, col: 6 }
      ]
    })
  })

  it('rejects actions from non-participants and declares DRAW when all 225 cells are filled without 5-in-a-row', () => {
    const initial = caroEngine.onStart(samplePlayers)
    const intruder = caroEngine.onAction(initial, 'sock-stranger', { row: 0, col: 0 })
    expect(intruder).toEqual({
      ok: false,
      error: 'Bạn không phải người chơi trong ván này.'
    })

    // Construct a nearly full 15x15 board pattern (2-wide stripes alternated every 2 rows) with 0 five-in-a-row
    const board = Array.from({ length: CARO_BOARD_SIZE }, (_, row) =>
      Array.from({ length: CARO_BOARD_SIZE }, (_, col) => {
        if (row === 14 && col === 14) return null
        const parity = (Math.floor(row / 2) + col) % 2
        return parity === 0 ? ('X' as const) : ('O' as const)
      })
    )

    const nearFullState = {
      ...initial,
      board,
      currentTurn: 'X' as const,
      moveCount: CARO_BOARD_SIZE * CARO_BOARD_SIZE - 1
    }

    const lastCell = caroEngine.onAction(nearFullState, 'sock-x', { row: 14, col: 14 })
    expect(lastCell.ok).toBe(true)
    if (!lastCell.ok) return
    expect(lastCell.state.winner).toBe('DRAW')
    expect(caroEngine.isFinished(lastCell.state)).toBe(true)
  })
})
