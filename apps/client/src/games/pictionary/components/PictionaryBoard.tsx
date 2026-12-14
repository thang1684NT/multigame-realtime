import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { Socket } from 'socket.io-client'
import { lobbyClient, type PictionaryPublicState } from '../../../lib/socket'
import { playGameSound, playTurnSound } from '../../shared/hooks/turn-sound'
import { useBreakSeconds } from '../hooks/useBreakSeconds'
import { CANVAS_HEIGHT, CANVAS_WIDTH, drawStrokeOnContext, paintDrawing } from '../draw'
import { DrawingTools, INK_COLORS } from './DrawingTools'
import { createStrokeSender } from '../stroke-sender'
import { WordPicker } from './WordPicker'
import { WordStrip } from './WordStrip'

const BRUSH_DEFAULT = 6

type PictionaryBoardProps = {
  socket: Socket | null
  roomCode: string
  state: PictionaryPublicState
  currentSocketId: string
  isHost: boolean
  ranked?: boolean
  /** Player list and chat, laid out on either side of the board. */
  players?: ReactNode
  side?: ReactNode
  /** Asked before ending somebody else's turn while they are drawing. */
  confirm?: (message: string) => Promise<boolean>
}

export default function PictionaryBoard({
  socket,
  roomCode,
  state,
  currentSocketId,
  isHost,
  ranked = false,
  players,
  side,
  confirm
}: PictionaryBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  // The sender outlives renders, so it reads the current socket and room through this ref.
  const linkRef = useRef({ socket, roomCode })
  linkRef.current = { socket, roomCode }
  const [sender] = useState(() =>
    createStrokeSender(async (stroke) => {
      const link = linkRef.current
      if (!link.socket) return
      try {
        await lobbyClient.sendDrawStroke(link.socket, { code: link.roomCode, ...stroke })
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Không thể gửi nét vẽ.')
        throw failure
      }
    })
  )

  const [color, setColor] = useState(INK_COLORS[0]!.color)
  const [size, setSize] = useState(BRUSH_DEFAULT)
  const [filling, setFilling] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const isDrawer = state.drawerSocketId === currentSocketId
  const breakSeconds = useBreakSeconds(state.startsAt)
  // Between rounds the server accepts nothing, so the board is closed until the break is over.
  const drawing = state.status === 'DRAWING' && breakSeconds === 0
  const onBreak = state.status === 'DRAWING' && breakSeconds > 0
  useEffect(() => {
    if (isDrawer && state.status === 'DRAWING') playTurnSound()
  }, [isDrawer, state.roundIndex, state.status])
  // Chime when somebody gets the word, but not for guesses already made before this screen opened.
  const correctSoFar = useRef(state.guessedSocketIds.length)
  useEffect(() => {
    if (state.guessedSocketIds.length > correctSoFar.current) playGameSound('correct')
    correctSoFar.current = state.guessedSocketIds.length
  }, [state.guessedSocketIds.length])
  /** The server's strokes, then whatever of ours it has not confirmed yet so the line never flickers away. */
  function repaint() {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    paintDrawing(ctx, state.strokes)
    for (const stroke of sender.unconfirmed()) drawStrokeOnContext(ctx, stroke)
  }
  useEffect(repaint, [state.strokes, state.roundIndex, state.status])
  useEffect(() => () => sender.clear(), [state.roundIndex, sender])

  function toNormalizedPoint(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget
    const rect = canvas.getBoundingClientRect()
    // The bounding box includes the CSS border; the drawing surface is inside it.
    const width = canvas.clientWidth || rect.width
    const height = canvas.clientHeight || rect.height
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left - canvas.clientLeft) / width))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top - canvas.clientTop) / height))
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!isDrawer || !drawing) return
    const pt = toNormalizedPoint(event)
    const ctx = canvasRef.current?.getContext('2d')
    if (filling) {
      // A fill is one click: a stroke of a single point that is sent straight away.
      sender.begin({ id: Math.random().toString(36).slice(2, 12), color, size, fill: true }, pt)
      if (ctx) drawStrokeOnContext(ctx, { points: [pt], color, size, fill: true })
      sender.end()
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    lastPointRef.current = pt
    // One id per pen press, so the server can join its batches into a single stroke.
    sender.begin({ id: Math.random().toString(36).slice(2, 12), color, size }, pt)

    if (ctx) drawStrokeOnContext(ctx, { points: [pt], color, size })
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !isDrawer || !drawing) return
    const pt = toNormalizedPoint(event)
    const prev = lastPointRef.current
    lastPointRef.current = pt
    sender.add(pt)

    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) drawStrokeOnContext(ctx, { points: prev ? [prev, pt] : [pt], color, size })
  }

  function handlePointerUp() {
    if (!drawingRef.current) return
    drawingRef.current = false
    sender.end()
  }

  async function run(command: () => Promise<unknown>, fallback: string) {
    setError('')
    try {
      await command()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback)
    }
  }

  function handleClear() {
    sender.clear()
    if (socket && isDrawer) void run(() => lobbyClient.clearCanvas(socket, roomCode), 'Không thể xóa bảng vẽ.')
  }

  function handleUndo() {
    // A line still waiting here has nothing to undo on the server.
    if (sender.dropUnsentPress()) {
      repaint()
      return
    }
    sender.clear()
    if (socket && isDrawer) void run(() => lobbyClient.undoStroke(socket, roomCode), 'Không thể hoàn tác.')
  }

  function handleChoose(word: string) {
    if (socket && isDrawer) void run(() => lobbyClient.choosePictionaryWord(socket, roomCode, word), 'Không đổi được từ.')
  }

  const undoRef = useRef(handleUndo)
  undoRef.current = handleUndo
  useEffect(() => {
    if (!isDrawer || !drawing) return
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      if (typing || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z') return
      event.preventDefault()
      undoRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isDrawer, drawing])

  const roundRef = useRef(state.roundIndex)
  roundRef.current = state.roundIndex

  async function handleEndRound() {
    if (!socket) return
    // Ending your own turn, or one nobody has started drawing, loses nothing.
    if (!isDrawer && state.strokes.length > 0 && confirm) {
      const asked = state.roundIndex
      if (!(await confirm(`${state.drawerNickname} đang vẽ dở. Kết thúc lượt này?`))) return
      if (roundRef.current !== asked) return
    }
    setBusy(true)
    await run(() => lobbyClient.endPictionaryRound(socket, roomCode), 'Không thể kết thúc vòng.')
    setBusy(false)
  }

  const picker =
    isDrawer && state.status === 'DRAWING' && state.choices && state.choices.length > 1 &&
    state.strokes.length === 0 && state.guessedSocketIds.length === 0 ? (
      <WordPicker choices={state.choices} current={state.secretWord} onChoose={handleChoose} />
    ) : null

  return (
    <section className="pic-board" aria-labelledby="pictionary-heading">
      <WordStrip
        state={state}
        isDrawer={isDrawer}
        onBreak={onBreak}
        action={
          drawing && !ranked && (isHost || isDrawer) ? (
            <button type="button" className="secondary pic-end-round" disabled={busy} onClick={() => void handleEndRound()}>
              Kết thúc vòng
            </button>
          ) : undefined
        }
      />

      <div className="pic-columns">
        {players && <div className="pic-players">{players}</div>}
        <div className="pic-stage">
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="pic-paper-area">
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              className={isDrawer && drawing ? 'draw-canvas drawable' : 'draw-canvas'}
              aria-label="Bảng vẽ Pictionary"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
            {onBreak && (
              <div className="pic-break">
                <div role="status">
                  <p>Đáp án là</p>
                  <strong>{state.revealedWord}</strong>
                  {state.lastRound && (
                    <p className="pic-break-score">
                      {state.lastRound.correct} trên {state.lastRound.total} người đoán đúng
                    </p>
                  )}
                </div>
                <p className="pic-break-next">
                  <span aria-hidden="true">{breakSeconds}</span>
                  {isDrawer ? 'Đến lượt bạn vẽ, chuẩn bị nhé' : `Sắp đến lượt ${state.drawerNickname} vẽ`}
                </p>
                {picker}
              </div>
            )}
            {/* Laid over the board so that it leaving on the first stroke cannot move the canvas. */}
            {!onBreak && picker && <div className="pic-choices-overlay">{picker}</div>}
          </div>
          {isDrawer && state.status === 'DRAWING' && <p className="pic-rotate-tip">Xoay ngang điện thoại để vẽ rộng hơn.</p>}
          {isDrawer && state.status === 'DRAWING' && (
            <DrawingTools
              color={color}
              size={size}
              onColor={setColor}
              onSize={setSize}
              onUndo={handleUndo}
              onClear={handleClear}
              canUndo={state.strokes.length > 0}
              canClear={state.strokes.length > 0}
              filling={filling}
              onFilling={setFilling}
            />
          )}
        </div>
        {side && <aside className="pic-side">{side}</aside>}
      </div>
    </section>
  )
}
