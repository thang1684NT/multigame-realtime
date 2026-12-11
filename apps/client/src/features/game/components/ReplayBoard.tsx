import type { DrawStroke } from '@multigame/contracts'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef } from 'react'

const glyphs: Record<string, string> = {
  wk: '♔',
  wq: '♕',
  wr: '♖',
  wb: '♗',
  wn: '♘',
  wp: '♙',
  bk: '♚',
  bq: '♛',
  br: '♜',
  bb: '♝',
  bn: '♞',
  bp: '♟'
}
type Action = { actor: string; type: string; payload: { row?: number; col?: number } }
type State = { pgn?: string; board?: Array<Array<string | null>>; strokes?: DrawStroke[] }
export default function ReplayBoard({
  game,
  state,
  actions,
  step,
  participants
}: {
  game: string
  state: State
  actions: Action[]
  step: number
  participants: Array<{ socketId: string }>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const position = useMemo(() => {
    if (game === 'CHESS') {
      const source = new Chess()
      if (state.pgn) source.loadPgn(state.pgn)
      const replay = new Chess()
      for (const move of source.history().slice(0, step)) replay.move(move)
      return replay
        .board()
        .flat()
        .map((piece) => (piece ? glyphs[piece.color + piece.type] : ''))
    }
    const board = Array.from({ length: 225 }, () => '')
    for (const action of actions.slice(0, step))
      if (
        action.type === 'caro:move' &&
        action.payload.row !== undefined &&
        action.payload.col !== undefined
      )
        board[action.payload.row * 15 + action.payload.col] =
          participants[0]?.socketId === action.actor ? 'X' : 'O'
    return board
  }, [game, state.pgn, actions, step, participants])
  useEffect(() => {
    if (game !== 'PICTIONARY') return
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 640, 380)
    for (const stroke of state.strokes ?? []) {
      context.strokeStyle = stroke.color
      context.lineWidth = stroke.size
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.beginPath()
      stroke.points.forEach((point, index) => {
        if (index) context.lineTo(point.x * 640, point.y * 380)
        else context.moveTo(point.x * 640, point.y * 380)
      })
      context.stroke()
    }
  }, [game, state.strokes])
  return game === 'PICTIONARY' ? (
    <div>
      <p>Bảng vẽ của vòng cuối</p>
      <canvas
        ref={canvas}
        width={640}
        height={380}
        className="draw-canvas"
        aria-label="Bản vẽ cuối ván"
      />
    </div>
  ) : (
    <div
      role="grid"
      aria-label="Bàn replay"
      className={game === 'CHESS' ? 'chess-grid' : 'replay-caro-grid'}
    >
      {position.map((piece, index) => (
        <span
          role="gridcell"
          key={index}
          className={
            game === 'CHESS'
              ? `chess-cell ${(Math.floor(index / 8) + (index % 8)) % 2 ? 'dark-square' : 'light-square'}`
              : 'replay-caro-cell'
          }
        >
          {piece}
        </span>
      ))}
    </div>
  )
}
