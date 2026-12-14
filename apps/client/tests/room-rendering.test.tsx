import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ActiveRoom, DrawStroke, PictionaryPublicState } from '@multigame/contracts'
import { MemoryRouter } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import { afterEach, expect, it, vi } from 'vitest'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { ReadyCountdown, RoomPlayers } from '../src/features/room/components/RoomPlayers'
import PictionaryBoard from '../src/games/pictionary/components/PictionaryBoard'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const round: PictionaryPublicState = {
  status: 'DRAWING', roundIndex: 0, totalRounds: 3, drawerSocketId: 'a', drawerNickname: 'An',
  roundDurationSec: 60, roundEndsAt: new Date(Date.now() + 60000).toISOString(), wordLength: 3,
  secretWord: null, scores: {}, strokes: [], guessedSocketIds: [], revealedWord: null
}
const dot = (x: number): DrawStroke => ({ points: [{ x, y: 0.5 }], color: 'black', size: 3 })

function canvasContext() {
  const ctx = {
    fillRect: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(),
    arc: vi.fn(), fill: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn()
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  return ctx
}

it('paints only appended strokes and rebuilds replaced, cleared and new round histories', () => {
  const ctx = canvasContext()
  const board = (strokes: DrawStroke[], roundIndex = 0) => <PictionaryBoard socket={null} roomCode="ROOM"
    currentSocketId="b" isHost={false} state={{ ...round, strokes, roundIndex }} />
  const first = dot(0.1), second = dot(0.2), third = dot(0.3)
  const { rerender } = render(board([first]))
  rerender(board([first, second]))
  expect(ctx.fillRect).toHaveBeenCalledTimes(1)
  expect(ctx.arc).toHaveBeenCalledTimes(2)
  rerender(board([third, second, first]))
  expect(ctx.fillRect).toHaveBeenCalledTimes(2)
  expect(ctx.arc).toHaveBeenCalledTimes(5)
  rerender(board([first, second, third]))
  expect(ctx.arc).toHaveBeenCalledTimes(8)
  rerender(board([first, second, third, dot(0.4)], 1))
  expect(ctx.arc).toHaveBeenCalledTimes(12)
  rerender(board([], 1))
  expect(ctx.fillRect).toHaveBeenCalledTimes(5)
  expect(ctx.arc).toHaveBeenCalledTimes(12)
})

it('discards pending pointer batches when the board clears or the round changes', () => {
  vi.useFakeTimers()
  canvasContext()
  const emit = vi.fn(), socket = { emit } as unknown as Socket
  const board = (roundIndex: number) => <PictionaryBoard socket={socket} roomCode="ROOM"
    currentSocketId="a" isHost state={{ ...round, roundIndex, strokes: [] }} />
  const { rerender } = render(board(0))
  const canvas = screen.getByLabelText('Bảng vẽ Pictionary')
  canvas.setPointerCapture = vi.fn()
  fireEvent.pointerDown(canvas)
  fireEvent.pointerMove(canvas)
  rerender(board(0))
  act(() => vi.advanceTimersByTime(50))
  fireEvent.pointerDown(canvas)
  fireEvent.pointerMove(canvas)
  rerender(board(1))
  act(() => vi.advanceTimersByTime(50))
  fireEvent.pointerUp(canvas)
  expect(emit).not.toHaveBeenCalled()
})

it('aligns readiness to a fractional second and stops at zero', () => {
  vi.useFakeTimers()
  render(<ReadyCountdown deadline={Date.now() + 1250} />)
  expect(screen.getByText(/trong 2s/)).toBeVisible()
  act(() => vi.advanceTimersByTime(250))
  expect(screen.getByText(/trong 1s/)).toBeVisible()
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText(/trong 0s/)).toBeVisible()
  expect(vi.getTimerCount()).toBe(0)
})

it('updates the active turn and total clock at their separate boundaries, then freezes on finish', () => {
  vi.useFakeTimers()
  const now = Date.now(), joinedAt = new Date(now).toISOString()
  const X = { socketId: 'a', nickname: 'An', joinedAt }, O = { socketId: 'b', nickname: 'Bao', joinedAt }
  const room: ActiveRoom = {
    code: 'ROOM', name: 'Caro', game: 'CARO', visibility: 'PUBLIC', status: 'PLAYING', maxPlayers: 2,
    hostSocketId: 'a', players: [X, O], messages: [], pictionaryState: null, createdAt: joinedAt,
    caroState: { currentTurn: 'X', players: { X, O }, board: [], moveCount: 0, winner: null,
      winningLine: null, lastMove: null, turnDeadlineAt: now + 5250,
      clock: { remaining: { X: 12500, O: 15000 }, lastTick: now, incrementMs: 0 } }
  }
  const client = new QueryClient()
  const view = (value: ActiveRoom) => <MemoryRouter><QueryClientProvider client={client}>
    <DialogProvider><RoomPlayers room={value} arena /></DialogProvider>
  </QueryClientProvider></MemoryRouter>
  const { rerender } = render(view(room))
  expect(screen.getByRole('timer')).toHaveTextContent('6s')
  act(() => vi.advanceTimersByTime(250))
  expect(screen.getByRole('timer')).toHaveTextContent('5s')
  expect(screen.getByLabelText('Thời gian còn lại của An')).toHaveTextContent('0:12')
  act(() => vi.advanceTimersByTime(251))
  expect(screen.getByLabelText('Thời gian còn lại của An')).toHaveTextContent('0:11')
  rerender(view({ ...room, caroState: { ...room.caroState!, winner: 'X' } }))
  expect(screen.queryByRole('timer')).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})
