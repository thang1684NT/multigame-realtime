import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import type { XiangqiState } from '@multigame/contracts/xiangqi'
import { squareIndex } from '@multigame/xiangqi-rules'
import { XiangqiEffects } from '../src/games/xiangqi/components/XiangqiEffects'
import { xiangqiImpact } from '../src/games/xiangqi/xiangqi-effects'

function position(): XiangqiState {
  const board: XiangqiState['board'] = Array(90).fill(null)
  board[squareIndex('e0')] = { color: 'r', role: 'K', identity: 'K', revealed: true }
  board[squareIndex('e9')] = { color: 'b', role: 'K', identity: 'K', revealed: true }
  board[squareIndex('b9')] = { color: 'b', role: 'N', identity: null, revealed: false }
  return { variant: 'HIDDEN', board, moves: [], captures: [], players: { r: { socketId: 'red', nickname: 'Đỏ' }, b: { socketId: 'black', nickname: 'Đen' } }, turn: 'r', check: false, winner: null, reason: null, remaining: { r: 1200000, b: 1200000 }, incrementMs: 0, turnSeconds: 60, turnDeadlineAt: 60000, startsAt: 0, lastTick: 0, drawOffer: null }
}
function capture(before: XiangqiState) {
  const after = structuredClone(before)
  const piece = { color: 'r', role: 'C', identity: 'C', revealed: true } as const
  after.board[squareIndex('b9')] = piece
  after.moves.push({ from: 'b2', to: 'b9', piece })
  // Even a capturer's private identity must not be painted on an unrevealed victim.
  after.captures.push({ by: 'r', color: 'b', identity: 'R', revealed: false })
  return after
}

describe('Xiangqi public animation snapshots', () => {
  it('keeps a hidden victim blank in both halves of the capture animation', () => {
    const before = position(), after = capture(before)
    const impact = xiangqiImpact({ matchId: 'one', state: before }, { matchId: 'one', state: after })
    expect(impact).toMatchObject({ role: null, color: 'b', square: squareIndex('b9'), finishing: false })
    const { container } = render(<XiangqiEffects impact={impact} side="r" />)
    expect(container.querySelectorAll('.xq-shard .xq-concealed')).toHaveLength(2)
    expect(container.querySelectorAll('.xq-piece-face')).toHaveLength(0)
    expect(container.querySelector('.xq-effect-layer')).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows an already revealed victim and places the impact correctly for either side', () => {
    const before = position()
    before.board[squareIndex('b9')]!.revealed = true
    const impact = xiangqiImpact({ matchId: 'one', state: before }, { matchId: 'one', state: capture(before) })
    expect(impact?.role).toBe('N')
    const { container, rerender } = render(<XiangqiEffects impact={impact} side="r" />)
    expect(container.querySelector<HTMLElement>('.xq-impact')?.style.top).toBe('0%')
    rerender(<XiangqiEffects impact={impact} side="b" />)
    expect(container.querySelector<HTMLElement>('.xq-impact')?.style.top).toBe('90%')
  })

  it('does not replay captures on first sync, duplicate publication, catch-up or a new match', () => {
    const before = position(), after = capture(before), current = { matchId: 'one', state: after }
    expect(xiangqiImpact(null, current)).toBeNull()
    expect(xiangqiImpact(current, { ...current, state: structuredClone(after) })).toBeNull()
    expect(xiangqiImpact({ matchId: 'old', state: before }, current)).toBeNull()
    after.moves.push(after.moves[0])
    expect(xiangqiImpact({ matchId: 'one', state: before }, current)).toBeNull()
  })

  it('targets the losing general only for checkmate and never repeats the finishing animation', () => {
    const before = position(), after = capture(before)
    Object.assign(after, { winner: 'r', reason: 'CHECKMATE' })
    const current = { matchId: 'one', state: after }
    expect(xiangqiImpact({ matchId: 'one', state: before }, current)).toMatchObject({ finishing: true, square: squareIndex('e9'), color: 'b', role: 'K' })
    expect(xiangqiImpact(current, current)).toBeNull()
    after.reason = 'RESIGN'
    after.moves = []; after.captures = []
    expect(xiangqiImpact({ matchId: 'one', state: before }, current)).toBeNull()
  })
})
