import type { DrawStroke } from '@multigame/contracts'
import type { UnoAction, UnoCard, UnoColor, UnoPlacement } from '@multigame/contracts/uno'
import { colorLabel, unoCardLabel } from '../../../games/uno/skin'
import { replayChessPosition } from '../../../games/chess/hooks/useChessPosition'
import { useEffect, useMemo, useRef } from 'react'
import { XiangqiBoard } from '../../../games/xiangqi/XiangqiBoard'
import { codeType, parseFen, squareIndex, XIANGQI_START_FEN } from '@multigame/xiangqi-rules'
import type { XiangqiPiece, XiangqiMove, XiangqiVariant } from '@multigame/contracts/xiangqi'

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
type Action = { actor: string; type: string; payload: { row?: number; col?: number; from?: string; to?: string; piece?: XiangqiPiece; type?: UnoAction['type']; card?: UnoCard; chosenColor?: UnoColor } }
type State = { pgn?: string; moves?: string[] | XiangqiMove[]; board?: Array<Array<string | null>> | Array<XiangqiPiece | null>; strokes?: DrawStroke[]; variant?: XiangqiVariant; winnerSocketId?: string | null; placements?: UnoPlacement[] | null; awardPoints?: number; departedSocketIds?: string[] }

function unoMoveLabel({ type, card, chosenColor }: Action['payload']) {
  if (type === 'draw') return 'rút bài'
  if (type === 'pass') return 'bỏ lượt'
  if (type === 'callUno') return 'hô MỘT!'
  return `đánh ${card ? unoCardLabel(card) : 'bài'}${chosenColor ? `, chọn ${colorLabel(chosenColor)}` : ''}`
}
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
  participants: Array<{ socketId: string; nickname?: string }>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const position = useMemo(() => {
    if (game === 'CHESS') {
      const replay = replayChessPosition({ pgn: state.pgn, moves: state.moves?.filter((move): move is string => typeof move === 'string') }, step)
      return replay
        .board()
        .flat()
        .map((piece) => (piece ? glyphs[piece.color + piece.type] : ''))
    }
    if (game !== 'CARO') return []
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
  }, [game, state.pgn, state.moves, actions, step, participants])
  const xiangqiBoard = useMemo(() => {
    if (game !== 'XIANGQI') return []
    const board: Array<XiangqiPiece | null> = [...parseFen(XIANGQI_START_FEN).board].map(value => {
      if (!value) return null
      const role = codeType(Math.abs(value)), revealed = state.variant !== 'HIDDEN' || role === 'K'
      return { color: value > 0 ? 'r' : 'b', role, revealed, identity: revealed ? role : null }
    })
    for (const action of actions.slice(0, step)) {
      if (action.type !== 'xiangqi:move' || !action.payload.from || !action.payload.to || !action.payload.piece) continue
      board[squareIndex(action.payload.to)] = { ...action.payload.piece }
      board[squareIndex(action.payload.from)] = null
    }
    return board
  }, [game, state.variant, actions, step])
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
  if (game === 'MEONO') {
    const payload = actions[step - 1]?.payload
    return <div role="status" aria-label="Diễn biến Mèo Nổ">
      <h3>{participants.find(p => p.socketId === state.winnerSocketId)?.nickname} thắng ván Mèo Nổ</h3>
      <p>{payload && 'text' in payload && typeof payload.text === 'string' ? payload.text : 'Bắt đầu ván Mèo Nổ'}</p>
    </div>
  }
  if (game === 'UNO') {
    const nameOf = (socketId: string) => participants.find((participant) => participant.socketId === socketId)?.nickname ?? 'Người chơi'
    const move = actions[step - 1]
    return (
      <div role="status" aria-label="Kết quả ván MỘT!">
        {actions.length > 0 && <p>{move ? `${nameOf(move.actor)} ${unoMoveLabel(move.payload)}` : 'Bắt đầu ván MỘT!'}</p>}
        <p>{nameOf(state.winnerSocketId ?? '')} thắng ván MỘT!{state.awardPoints !== undefined ? ` · Điểm thưởng ${state.awardPoints}` : ''}</p>
        <ol>
          {(state.placements ?? []).map((placement) => (
            <li key={placement.socketId}>Hạng {placement.place}: {nameOf(placement.socketId)}{state.departedSocketIds?.includes(placement.socketId) && ' (đã rời bàn)'} — {placement.handPoints} điểm còn lại</li>
          ))}
        </ol>
      </div>
    )
  }
  return game === 'XIANGQI' ? <div className="xq-replay xq-skin-wood"><XiangqiBoard board={xiangqiBoard} /></div> : game === 'PICTIONARY' ? (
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
