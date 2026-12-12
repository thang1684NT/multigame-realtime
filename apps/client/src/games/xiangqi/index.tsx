import { useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { legalMoves, typeCode, squareName } from '@multigame/xiangqi-rules'
import { jieqiLegalMoves } from '@multigame/xiangqi-rules/jieqi'
import { XIANGQI_PIECE_NAMES, XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { useAppStore } from '../../stores/app.store'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'
import { useCountdown } from '../../features/game/hooks/useCountdown'
import { playGameSound } from '../shared/hooks/turn-sound'
import { XiangqiBoard } from './XiangqiBoard'
import { useXiangqiUi } from './xiangqi-ui.store'
import { XiangqiPlayerCard } from './components/XiangqiPlayerCard'
import { XiangqiResult } from './components/XiangqiResult'
import { XiangqiIcon } from './components/XiangqiUi'
import { XiangqiPiece } from './XiangqiPiece'
import { xiangqiImpact, type XiangqiEffectSnapshot, type XiangqiImpact } from './xiangqi-effects'

export default function XiangqiGame() {
  const { room, socket, connected } = useAppStore(), state = room?.xiangqiState
  const action = useRoomActions()
  const [selected, setSelected] = useState(-1), [now, setNow] = useState(Date.now())
  const { flipped, sound, flip, toggleSound, expanded, setExpanded } = useXiangqiUi()
  const [impact, setImpact] = useState<XiangqiImpact | null>(null)
  const previousPosition = useRef<XiangqiEffectSnapshot | null>(null)
  const impactTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const countdown = useCountdown(state?.startsAt)
  const side = state?.players.r.socketId === socket?.id ? 'r' : state?.players.b.socketId === socket?.id ? 'b' : null
  const previousPly = useRef(state?.moves.length ?? 0)
  const previousCaptures = useRef(state?.captures.length ?? 0)
  const pending = useRef<{ signature: string; id: string } | null>(null)
  const warned = useRef('')
  useEffect(() => {
    if (!state) return
    const current = { matchId: room?.matchId, state }
    const next = xiangqiImpact(previousPosition.current, current)
    const changedMatch = previousPosition.current?.matchId !== current.matchId
    previousPosition.current = current
    if (next || changedMatch) {
      if (impactTimer.current) clearTimeout(impactTimer.current)
      setImpact(next)
      if (next) impactTimer.current = setTimeout(() => setImpact(null), next.finishing ? 1800 : 1500)
    }
  }, [room?.matchId, state])
  useEffect(() => () => { if (impactTimer.current) clearTimeout(impactTimer.current) }, [])
  useEffect(() => {
    if (!socket) return
    const reset = () => {
      previousPosition.current = null
      if (impactTimer.current) clearTimeout(impactTimer.current)
      impactTimer.current = null
      setImpact(null)
    }
    socket.on('disconnect', reset)
    socket.on('connect', reset)
    return () => { socket.off('disconnect', reset); socket.off('connect', reset) }
  }, [socket])
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 250); return () => clearInterval(timer) }, [])
  useEffect(() => { setSelected(-1); pending.current = null }, [state?.moves.length, room?.matchId])
  useEffect(() => {
    if (sound && state && state.moves.length > previousPly.current) playGameSound(state.captures.length > previousCaptures.current ? 'capture' : 'move', 'bamboo')
    previousPly.current = state?.moves.length ?? 0
    previousCaptures.current = state?.captures.length ?? 0
  }, [state?.moves.length, sound])
  useEffect(() => {
    if (sound && state && state.turn === side && !state.winner && !countdown) playGameSound('turn', 'bamboo')
  }, [state?.turn, state?.winner, side, countdown, sound])
  const activeRemaining = state && state.remaining[state.turn] >= 0 ? state.remaining[state.turn] - Math.max(0, Math.min(now, state.turnDeadlineAt) - state.lastTick) : Infinity
  const seconds = state ? Math.max(0, Math.min(Math.ceil((state.turnDeadlineAt - now) / 1000), Math.ceil(activeRemaining / 1000))) : 0
  useEffect(() => {
    if (!sound || !state || state.winner || countdown || state.turn !== side || seconds < 1 || seconds > 5) return
    const key = `${state.turnDeadlineAt}:${seconds}`
    if (warned.current !== key) { warned.current = key; playGameSound('warning', 'bamboo') }
  }, [state?.turnDeadlineAt, state?.turn, state?.winner, seconds, countdown, side, sound])
  const legal = useMemo(() => {
    if (!state || selected < 0 || state.turn !== side || state.winner) return []
    const position = { turn: state.turn, halfmove: 0, fullmove: 1 }
    const moves = state.variant === 'HIDDEN'
      ? jieqiLegalMoves({ ...position, pieces: state.board })
      : legalMoves({ ...position, board: Int8Array.from(state.board, piece => piece ? typeCode(piece.role) * (piece.color === 'r' ? 1 : -1) : 0) })
    return moves.filter(move => move.from === selected).map(move => move.to)
  }, [state, selected, side])
  if (!state || !room) return null
  const playing = Boolean(side && !state.winner && !countdown)
  const point = (index: number) => {
    if (!playing || action.busy || !connected) return
    if (state.board[index]?.color === side) { setSelected(index === selected ? -1 : index); return }
    if (!legal.includes(index)) return
    const from = squareName(selected), to = squareName(index), signature = `${room.matchId}:${state.moves.length}:${from}${to}`
    if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() }
    const clientActionId = pending.current.id
    void action.run(async () => {
      await action.command('xiangqi:move', { code: room.code, from, to, clientActionId })
      setSelected(-1)
    })
  }
  const viewSide = flipped ? side === 'b' ? 'r' : 'b' : side ?? 'r'
  const player = (color: 'r' | 'b') => room.players.find(player => player.socketId === state.players[color].socketId)
  const ownColor = side ?? 'r', top = ownColor === 'r' ? 'b' : 'r'
  return <section className="xq-stage xq-skin-wood" aria-label="Ván cờ tướng">
    <header className="xq-stage-heading">
      <span className="xq-eyebrow">{XIANGQI_VARIANTS[state.variant].label}</span>
      <div className="xq-stage-tools"><span className="xq-turn" role="status">{state.winner ? state.winner === 'DRAW' ? 'Ván hòa' : 'Ván đã kết thúc' : countdown ? `Khai cuộc sau ${countdown}s` : `${state.turn === 'r' ? 'Đỏ' : 'Đen'} đi${state.check ? ' · Chiếu tướng!' : ''}`}</span><button type="button" className="xq-expand" aria-label={expanded ? 'Thu gọn bàn cờ' : 'Mở rộng bàn cờ'} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}<span>{expanded ? 'Thu gọn' : 'Mở rộng bàn'}</span></button></div>
    </header>
    <div className="xq-player-seat xq-seat-opponent"><XiangqiPlayerCard room={room} player={player(top)} color={top} now={now} arena /></div>
    <div className="xq-board-surround">
      <XiangqiBoard board={state.board} side={viewSide} selected={selected} legal={legal}
        last={state.moves.at(-1)} check={state.check} turn={state.turn} ply={state.moves.length}
        onSquare={point} disabled={!playing || !connected || action.busy || state.turn !== side} impact={impact} />
    </div>
    <div className="xq-player-seat xq-seat-self"><XiangqiPlayerCard room={room} player={player(ownColor)} color={ownColor} now={now} arena /></div>
    <div className="xq-board-footer"><span>Hoàng Mộc · {state.moves.length} nước</span><div><button type="button" aria-label="Đổi hướng bàn cờ" title="Đổi hướng bàn cờ" onClick={flip}><XiangqiIcon name="flip" size={16} /></button><button type="button" aria-label={sound ? 'Tắt âm thanh cờ tướng' : 'Bật âm thanh cờ tướng'} aria-pressed={sound} onClick={toggleSound}>{sound ? 'Âm thanh bật' : 'Âm thanh tắt'}</button></div></div>
    <div className="xq-captures" role="group" aria-label="Quân bị ăn">
      {([top, ownColor] as const).map(color => <div key={color} className={`xq-capture-rail ${color === ownColor ? 'xq-capture-self' : 'xq-capture-opponent'}`}><small>{color === 'r' ? 'Đỏ' : 'Đen'} đã ăn <strong>{state.captures.filter(capture => capture.by === color).length}</strong></small>
        <span>{state.captures.filter(capture => capture.by === color).map((capture, index) => <span key={index}
          className={`xq-captured xq-${capture.color}`} role="img" aria-label={capture.identity ? `${XIANGQI_PIECE_NAMES[capture.identity]} ${capture.color === 'r' ? 'đỏ' : 'đen'}` : `Quân úp ${capture.color === 'r' ? 'đỏ' : 'đen'}`} title={capture.identity ? XIANGQI_PIECE_NAMES[capture.identity] : 'Quân úp · chỉ người ăn được xem'}>
          <XiangqiPiece color={capture.color} role={capture.identity} /></span>)}</span></div>)}
    </div>
    <XiangqiResult key={room.matchId} room={room} />
    {action.error && <p className="field-error xq-stage-error" role="alert">{action.error}</p>}
  </section>
}
