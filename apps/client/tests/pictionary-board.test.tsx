import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PictionaryBoard from '../src/games/pictionary/components/PictionaryBoard'
import { rankPlayers } from '../src/games/pictionary/components/FinalRanking'
import { lobbyClient, type PictionaryPublicState } from '../src/lib/socket'

const state: PictionaryPublicState = {
  status: 'DRAWING', roundIndex: 0, totalRounds: 3, drawerSocketId: 'me', drawerNickname: 'Vẽ', roundDurationSec: 80,
  roundEndsAt: new Date(Date.now() + 80_000).toISOString(), wordLength: 7, secretWord: 'con mèo', strokes: [], scores: {},
  guessedSocketIds: [], revealedWord: null
}

/** A 640x380 drawing surface with a 1px border, placed at (100, 50) on screen. */
function setup(patch: Partial<PictionaryPublicState> = {}) {
  render(<PictionaryBoard socket={{} as Socket} roomCode="K7M4P2" state={{ ...state, ...patch }} currentSocketId="me" isHost />)
  const canvas = screen.getByLabelText('Bảng vẽ Pictionary') as HTMLCanvasElement
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 642, height: 382, right: 742, bottom: 432, x: 100, y: 50, toJSON: () => ({}) })
  for (const [key, value] of Object.entries({ clientLeft: 1, clientTop: 1, clientWidth: 640, clientHeight: 380 }))
    Object.defineProperty(canvas, key, { value, configurable: true })
  canvas.setPointerCapture = () => {}
  return canvas
}
const at = (x: number, y: number) => ({ clientX: 101 + x, clientY: 51 + y, pointerId: 1 })
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(40) })

describe('Pictionary drawing', () => {
  let sent: Array<{ points: Array<{ x: number; y: number }>; id?: string }>
  beforeEach(() => {
    // jsdom has no PointerEvent, so fired pointer events would carry no coordinates.
    vi.stubGlobal('PointerEvent', class extends MouseEvent {
      pointerId = 1
    })
    vi.useFakeTimers()
    sent = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(lobbyClient, 'sendDrawStroke').mockImplementation(async (_socket, input) => {
      sent.push(input)
      return { ok: true, stroke: input }
    })
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('maps the pointer to the drawing surface, not to the bordered box around it', async () => {
    const canvas = setup()
    fireEvent.pointerDown(canvas, at(320, 190))
    fireEvent.pointerUp(canvas, at(320, 190))
    expect(sent.map((batch) => batch.points)).toEqual([[{ x: 0.5, y: 0.5 }]])
  })

  it('shows the last answer and ignores the pointer until the break is over', async () => {
    const canvas = setup({
      startsAt: new Date(Date.now() + 5000).toISOString(),
      revealedWord: 'lâu đài',
      lastRound: { correct: 2, total: 2 }
    })
    expect(screen.getByRole('status').textContent).toContain('lâu đài')
    expect(screen.getByText('2 trên 2 người đoán đúng')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Kết thúc vòng' })).toBeNull()
    fireEvent.pointerDown(canvas, at(10, 10))
    fireEvent.pointerUp(canvas, at(10, 10))
    expect(sent).toHaveLength(0)

    await act(async () => { await vi.advanceTimersByTimeAsync(5250) })
    expect(screen.queryByText('2 trên 2 người đoán đúng')).toBeNull()
    fireEvent.pointerDown(canvas, at(10, 10))
    fireEvent.pointerUp(canvas, at(10, 10))
    expect(sent).toHaveLength(1)
  })

  it('keeps one batch on the wire and puts what was drawn meanwhile into the next', async () => {
    let reply = () => {}
    vi.mocked(lobbyClient.sendDrawStroke).mockImplementation((_socket, input) => {
      sent.push(input)
      return new Promise((resolve) => { reply = () => resolve({ ok: true, stroke: input }) })
    })
    const canvas = setup()
    fireEvent.pointerDown(canvas, at(64, 38))
    fireEvent.pointerMove(canvas, at(128, 38))
    await flush()
    expect(sent).toHaveLength(1)
    for (const x of [192, 256, 320]) {
      fireEvent.pointerMove(canvas, at(x, 38))
      await flush()
    }
    expect(sent).toHaveLength(1)
    fireEvent.pointerUp(canvas, at(320, 38))
    await act(async () => { reply() })
    await flush()
    expect(sent.map((batch) => batch.points.map((point) => point.x))).toEqual([[0.1, 0.2], [0.2, 0.3, 0.4, 0.5]])
  })

  it('sends a fill as a fill, not as a dot', () => {
    const canvas = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Tô vùng' }))
    fireEvent.pointerDown(canvas, at(320, 190))
    fireEvent.pointerUp(canvas, at(320, 190))
    expect(sent).toMatchObject([{ fill: true, points: [{ x: 0.5, y: 0.5 }] }])
  })

  it('gives players with equal scores the same place', () => {
    const places = rankPlayers({ a: { nickname: 'An', score: 90 }, b: { nickname: 'Bình', score: 120 }, c: { nickname: 'Chi', score: 90 } })
    expect(places.map((row) => [row.nickname, row.rank])).toEqual([['Bình', 1], ['An', 2], ['Chi', 2]])
  })

  it('starts each batch at the last sent point and marks them as one pen press', async () => {
    const canvas = setup()
    fireEvent.pointerDown(canvas, at(64, 38))
    fireEvent.pointerMove(canvas, at(128, 38))
    await flush()
    fireEvent.pointerMove(canvas, at(192, 38))
    await flush()
    fireEvent.pointerUp(canvas, at(192, 38))
    expect(sent.map((batch) => batch.points.map((point) => point.x))).toEqual([[0.1, 0.2], [0.2, 0.3]])
    expect(sent[0]!.id).toBeTruthy()
    expect(sent[1]!.id).toBe(sent[0]!.id)

    fireEvent.pointerDown(canvas, at(320, 38))
    fireEvent.pointerUp(canvas, at(320, 38))
    expect(sent).toHaveLength(3)
    expect(sent[2]!.points).toHaveLength(1)
    expect(sent[2]!.id).not.toBe(sent[0]!.id)
  })
})
