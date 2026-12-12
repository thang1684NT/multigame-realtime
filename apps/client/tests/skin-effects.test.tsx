import { act, render, renderHook, screen } from '@testing-library/react'
import { createElement, type PropsWithChildren } from 'react'
import { Chess } from 'chess.js'
import type { ChessState } from '@multigame/contracts'
import type { SkinItem } from '@multigame/contracts/cosmetics'
import { afterEach, expect, it, vi } from 'vitest'
import { resolveSkinEffects } from '../src/features/cosmetics/runtime/registry'
import { useChessEffects } from '../src/features/cosmetics/runtime/useChessEffects'
import { ChessAnnouncements } from '../src/features/cosmetics/runtime/ChessEffects'
import { chessPositionView } from '../src/games/chess/hooks/useChessPosition'

vi.mock('motion/react', () => {
  const element = (tag: string) => (props: PropsWithChildren<Record<string, unknown>>) => createElement(tag, Object.fromEntries(Object.entries(props).filter(([key]) => !['initial', 'animate', 'exit', 'transition'].includes(key))), props.children)
  return { motion: { div: element('div'), span: element('span') }, AnimatePresence: ({ children }: PropsWithChildren) => children, useReducedMotion: () => false }
})
vi.mock('../src/games/shared/hooks/turn-sound', () => ({ playGameSound: vi.fn() }))
afterEach(() => vi.useRealTimers())
const skin = (theme: SkinItem['theme']) => ({ theme } as SkinItem)
function stateOf(chess: Chess): ChessState {
  return { fen: chess.fen(), pgn: chess.pgn(), moves: chess.history(), check: chess.isCheck(), winner: chess.isCheckmate() ? (chess.turn() === 'w' ? 'b' : 'w') : null, reason: chess.isCheckmate() ? 'CHECKMATE' : null, turn: chess.turn(), players: { w: { socketId: 'w', nickname: 'White' }, b: { socketId: 'b', nickname: 'Black' } }, remaining: { w: 300000, b: 300000 }, incrementMs: 0, lastTick: 0, drawOffer: null }
}
const useEffects = (state: ChessState) => { const view = chessPositionView(state); return useChessEffects(state, view.lastMove, view.cells, 2800) }
it('resolves only equipped local effects and respects explicit classic choices', () => {
  expect(resolveSkinEffects().finisher).toBe('classic')
  expect(resolveSkinEffects({ CAPTURE_EFFECT: skin({ preset: 'sakura' }) }).finisher).toBe('sakura-moonfall')
  expect(resolveSkinEffects({ CAPTURE_EFFECT: skin({ preset: 'sakura', finisherEffect: 'classic' }) }).finisher).toBe('classic')
})
it('keeps check visible beyond transient messages and clears it only after check is resolved', () => {
  vi.useFakeTimers()
  const effects = resolveSkinEffects({ BOARD: skin({ preset: 'sakura' }) })
  const { rerender } = render(<ChessAnnouncements check capture={null} effects={effects} />)
  act(() => vi.advanceTimersByTime(8000))
  expect(screen.getByText('CHIẾU TƯỚNG!')).toBeInTheDocument()
  rerender(<ChessAnnouncements check={false} capture={null} effects={effects} />)
  expect(screen.queryByText('CHIẾU TƯỚNG!')).not.toBeInTheDocument()
})
it('captures once, keeps the announcement for 2.8 seconds, and cleans up on unmount', () => {
  vi.useFakeTimers()
  const chess = new Chess(); chess.move('e4'); chess.move('d5')
  const { result, rerender, unmount } = renderHook(useEffects, { initialProps: stateOf(chess) })
  expect(result.current.capture).toBeNull()
  chess.move('exd5'); rerender(stateOf(chess))
  expect(result.current.capture).toMatchObject({ square: 'd5', piece: 'p', name: 'Tốt' })
  act(() => vi.advanceTimersByTime(2500)); expect(result.current.capture).not.toBeNull()
  act(() => vi.advanceTimersByTime(300)); expect(result.current.capture).toBeNull()
  unmount(); expect(vi.getTimerCount()).toBe(0)
})
it('plays the finisher on a new decisive ending, but never on initial history or a draw', () => {
  vi.useFakeTimers()
  const chess = new Chess(); ['f3', 'e5', 'g4'].forEach(move => chess.move(move))
  const { result, rerender } = renderHook(useEffects, { initialProps: stateOf(chess) })
  chess.move('Qh4#'); const mate = stateOf(chess); rerender(mate)
  expect(result.current.finish).toMatchObject({ square: 'e1', reason: 'CHECKMATE' })
  act(() => vi.advanceTimersByTime(3000)); expect(result.current.finish).toBeNull()
  const restored = renderHook(useEffects, { initialProps: mate }); expect(restored.result.current.finish).toBeNull()
  rerender(stateOf(new Chess())); rerender({ ...stateOf(new Chess()), winner: 'DRAW' }); expect(result.current.finish).toBeNull()
})
