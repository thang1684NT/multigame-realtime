import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type SubmitEvent } from 'react'
import type { Socket } from 'socket.io-client'
import { lobbyClient, type DrawStroke, type PictionaryPublicState } from '../../../lib/socket'
import { playTurnSound } from '../../shared/hooks/turn-sound'

const CANVAS_WIDTH = 640
const CANVAS_HEIGHT = 380
const STROKE_BATCH_INTERVAL_MS = 40

const PALETTE = [
  { color: '#1a2635', label: 'Đen' },
  { color: '#126553', label: 'Xanh lá' },
  { color: '#c0392b', label: 'Đỏ' },
  { color: '#2563eb', label: 'Xanh dương' },
  { color: '#d97706', label: 'Cam' },
  { color: '#ffffff', label: 'Tẩy' }
]

const BRUSH_SIZES = [3, 6, 12]

type PictionaryBoardProps = {
  socket: Socket | null
  roomCode: string
  state: PictionaryPublicState
  currentSocketId: string
  isHost: boolean
  ranked?: boolean
}

function drawStrokeOnContext(ctx: CanvasRenderingContext2D, stroke: DrawStroke) {
  if (stroke.points.length === 0) return
  ctx.save()
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (stroke.points.length === 1) {
    const pt = stroke.points[0]
    ctx.beginPath()
    ctx.arc(pt.x * CANVAS_WIDTH, pt.y * CANVAS_HEIGHT, stroke.size / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  ctx.beginPath()
  ctx.moveTo(stroke.points[0].x * CANVAS_WIDTH, stroke.points[0].y * CANVAS_HEIGHT)
  for (let index = 1; index < stroke.points.length; index += 1) {
    ctx.lineTo(stroke.points[index].x * CANVAS_WIDTH, stroke.points[index].y * CANVAS_HEIGHT)
  }
  ctx.stroke()
  ctx.restore()
}

export default function PictionaryBoard({
  socket,
  roomCode,
  state,
  currentSocketId,
  isHost,
  ranked = false
}: PictionaryBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const previewRef = useRef<HTMLCanvasElement>(null)
  const paintedRef = useRef<DrawStroke[] | null>(null)
  const sendingRef = useRef(new Set<DrawStroke>())
  const drawingRef = useRef(false)
  const pendingPointsRef = useRef<Array<{ x: number; y: number }>>([])
  const flushTimerRef = useRef<number | null>(null)

  const [color, setColor] = useState('#1a2635')
  const [size, setSize] = useState(6)
  const [guessText, setGuessText] = useState('')
  const [guessNotice, setGuessNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(state.roundDurationSec)

  const isDrawer = state.drawerSocketId === currentSocketId
  const spectator = !Object.hasOwn(state.scores, currentSocketId)
  useEffect(() => {
    if (isDrawer && state.status === 'DRAWING') playTurnSound()
  }, [isDrawer, state.roundIndex, state.status])
  const alreadyGuessed = state.guessedSocketIds.includes(currentSocketId)

  useEffect(() => {
    function updateClock() {
      const remaining = Math.max(0, Math.ceil((Date.parse(state.roundEndsAt) - Date.now()) / 1000))
      setSecondsLeft(remaining)
    }
    updateClock()
    if (state.status !== 'DRAWING') return
    const timer = window.setInterval(updateClock, 500)
    return () => window.clearInterval(timer)
  }, [state.roundEndsAt, state.status])

  function discardPreview() {
    if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current)
    flushTimerRef.current = null
    drawingRef.current = false
    pendingPointsRef.current = []
    sendingRef.current.clear()
    previewRef.current?.getContext('2d')?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  }

  useLayoutEffect(() => {
    paintedRef.current = null
    return discardPreview
  }, [roomCode, state.roundIndex, state.roundEndsAt, state.status, socket, isDrawer])

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const previous = paintedRef.current
    // Socket appends preserve stroke references. A replacement snapshot can be
    // longer than the old history and still contain a completely different drawing.
    const appended = previous && state.strokes.length > previous.length &&
      previous.every((stroke, index) => stroke === state.strokes[index])
    if (!appended) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
      if (!state.strokes.length) discardPreview()
    }
    for (let i = appended ? previous.length : 0; i < state.strokes.length; i++) {
      drawStrokeOnContext(ctx, state.strokes[i])
    }
    paintedRef.current = state.strokes
  }, [state.strokes, roomCode, state.roundIndex, state.roundEndsAt, state.status, socket, isDrawer])

  function flushPendingPoints() {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    const batch = pendingPointsRef.current
    if (!socket || batch.length === 0) return
    pendingPointsRef.current = []
    const stroke = { points: batch, color, size }
    sendingRef.current.add(stroke)
    void lobbyClient
      .sendDrawStroke(socket, { code: roomCode, ...stroke })
      .catch((failure) => {
        if (sendingRef.current.has(stroke))
          setError(failure instanceof Error ? failure.message : 'Không thể gửi nét vẽ.')
      })
      .finally(() => {
        if (!sendingRef.current.delete(stroke)) return
        const ctx = previewRef.current?.getContext('2d')
        if (!ctx) return
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
        for (const pending of sendingRef.current) drawStrokeOnContext(ctx, pending)
        drawStrokeOnContext(ctx, { points: pendingPointsRef.current, color, size })
      })
  }

  function toNormalizedPoint(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!socket || !isDrawer || state.status !== 'DRAWING') return
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    const pt = toNormalizedPoint(event)
    pendingPointsRef.current = [pt]

    const ctx = previewRef.current?.getContext('2d')
    if (ctx) drawStrokeOnContext(ctx, { points: [pt], color, size })
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !isDrawer || state.status !== 'DRAWING') return
    const pt = toNormalizedPoint(event)
    const batch = pendingPointsRef.current
    const prev = batch.at(-1)
    batch.push(pt)

    const ctx = previewRef.current?.getContext('2d')
    if (ctx) {
      drawStrokeOnContext(ctx, { points: prev ? [prev, pt] : [pt], color, size })
    }

    if (flushTimerRef.current === null) {
      flushTimerRef.current = window.setTimeout(flushPendingPoints, STROKE_BATCH_INTERVAL_MS)
    }
  }

  function handlePointerUp() {
    if (!drawingRef.current) return
    drawingRef.current = false
    flushPendingPoints()
  }

  async function handleClear() {
    if (!socket || !isDrawer) return
    discardPreview()
    setError('')
    try {
      await lobbyClient.clearCanvas(socket, roomCode)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể xóa bảng vẽ.')
    }
  }

  async function handleGuessSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setGuessNotice('')
    const trimmed = guessText.trim()
    if (!trimmed) {
      setError('Nhập câu đoán của bạn.')
      return
    }
    if (!socket) return

    setBusy(true)
    try {
      const result = await lobbyClient.submitGuess(socket, { code: roomCode, text: trimmed })
      setGuessText('')
      if (result.correct) {
        setGuessNotice(`Chính xác! Bạn nhận +${result.pointsEarned} điểm.`)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể gửi câu đoán.')
    } finally {
      setBusy(false)
    }
  }

  async function handleEndRound() {
    if (!socket) return
    setBusy(true)
    setError('')
    try {
      await lobbyClient.endPictionaryRound(socket, roomCode)
      setGuessNotice('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể kết thúc vòng.')
    } finally {
      setBusy(false)
    }
  }

  const sortedScores = Object.entries(state.scores)
    .map(([socketId, info]) => ({ socketId, ...info }))
    .sort(
      (left, right) => right.score - left.score || left.nickname.localeCompare(right.nickname, 'vi')
    )

  return (
    <section className="panel pictionary-section" aria-labelledby="pictionary-heading">
      <div className="list-heading caro-header">
        <div>
          <h2 id="pictionary-heading">
            Vẽ đoán chữ · Vòng {state.roundIndex + 1}/{state.totalRounds}
          </h2>
          <p className="hint">
            Người vẽ: <strong>{state.drawerNickname}</strong>
            {state.status === 'DRAWING' && (
              <>
                {' '}
                · Còn <strong>{secondsLeft}s</strong>
              </>
            )}
          </p>
        </div>

        <div className="caro-status-group">
          {state.status === 'DRAWING' && isDrawer && state.secretWord && (
            <span className="status-pill winner" data-testid="secret-word-badge">
              Từ khóa của bạn: {state.secretWord}
            </span>
          )}
          {state.status === 'DRAWING' && !isDrawer && (
            <span className="status-pill online">
              {state.hint ?? `Từ khóa gồm ${state.wordLength} ký tự`}
            </span>
          )}
          {state.status === 'FINISHED' && (
            <span className="status-pill winner">Đã kết thúc ván!</span>
          )}
          {state.status === 'DRAWING' && !ranked && (isHost || isDrawer) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void handleEndRound()}
            >
              Kết thúc vòng
            </button>
          )}
        </div>
      </div>

      {state.revealedWord && (
        <p className="notice pictionary-banner" role="status">
          Đáp án vòng vừa rồi: <strong>{state.revealedWord}</strong>
        </p>
      )}
      {guessNotice && (
        <p className="notice pictionary-banner" role="status">
          {guessNotice}
        </p>
      )}
      {error && (
        <p className="field-error pictionary-banner" role="alert">
          {error}
        </p>
      )}

      <div className="pictionary-layout">
        <div className="canvas-column">
          {isDrawer && state.status === 'DRAWING' && (
            <div className="draw-toolbar" aria-label="Công cụ vẽ">
              <div className="swatch-row">
                {PALETTE.map((item) => (
                  <button
                    key={item.color}
                    type="button"
                    className={color === item.color ? 'swatch active' : 'swatch'}
                    style={{ background: item.color }}
                    aria-label={`Màu ${item.label}`}
                    title={item.label}
                    onClick={() => setColor(item.color)}
                  />
                ))}
              </div>
              <div className="size-row">
                {BRUSH_SIZES.map((brush) => (
                  <button
                    key={brush}
                    type="button"
                    className={size === brush ? 'secondary active-size' : 'secondary'}
                    onClick={() => setSize(brush)}
                  >
                    {brush}px
                  </button>
                ))}
                <button type="button" className="danger" onClick={() => void handleClear()}>
                  Xóa hết
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              className={
                isDrawer && state.status === 'DRAWING' ? 'draw-canvas drawable' : 'draw-canvas'
              }
              style={{ gridArea: '1 / 1' }}
              aria-label="Bảng vẽ Pictionary"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
            {isDrawer && state.status === 'DRAWING' && (
              <canvas ref={previewRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT}
                className="draw-canvas" aria-hidden="true"
                style={{ gridArea: '1 / 1', pointerEvents: 'none', background: 'none', borderColor: 'transparent' }} />
            )}
          </div>

          {spectator && state.status === 'DRAWING' && <p className="hint">Bạn đang xem. Chỉ người chơi được đoán từ.</p>}
          {!spectator && !isDrawer && state.status === 'DRAWING' && (
            <form className="guess-form" onSubmit={handleGuessSubmit} noValidate>
              <label htmlFor="pictionary-guess-input" className="sr-only">
                Đoán từ khóa
              </label>
              <div className="inline-form">
                <input
                  id="pictionary-guess-input"
                  value={guessText}
                  disabled={busy || alreadyGuessed}
                  placeholder={
                    alreadyGuessed
                      ? 'Bạn đã đoán đúng vòng này!'
                      : 'Nhập từ khóa bạn đoán (không cần phân biệt dấu)…'
                  }
                  onChange={(event) => {
                    setGuessText(event.target.value)
                    setError('')
                  }}
                />
                <button type="submit" className="primary" disabled={busy || alreadyGuessed}>
                  Đoán
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="scoreboard-box" aria-label="Bảng điểm Pictionary">
          <h3>Bảng điểm</h3>
          <ul className="member-list">
            {sortedScores.map((entry, idx) => (
              <li key={entry.socketId} className="member-item">
                <span className="member-name">
                  #{idx + 1} {entry.nickname}
                </span>
                <span className="capacity-pill">{entry.score} điểm</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </section>
  )
}
