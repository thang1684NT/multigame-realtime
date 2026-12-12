import { useEffect, useMemo, useRef, useState } from 'react'
import { Crown, Play, Sparkles, Volume2 } from 'lucide-react'
import type { XiangqiPiece } from '@multigame/contracts/xiangqi'
import type { XiangqiImpact } from '../../../games/xiangqi/xiangqi-effects'
import { XiangqiBoard } from '../../../games/xiangqi/XiangqiBoard'
import { playXiangqiSound } from '../audio'
import { XiangqiSkinProvider } from '../context'
import { xiangqiSkinClasses, xiangqiSkinStyle, type XiangqiSkin } from '../resolve'

type PreviewEvent = { kind: 'move' | 'capture' | 'check' | 'finish'; key: number }
const piece = (color: 'r' | 'b', role: XiangqiPiece['role']): XiangqiPiece => ({ color, role, identity: role, revealed: true })

const buildPreview = () => {
  const board = Array<XiangqiPiece | null>(90).fill(null)
  const at = (column: number, row: number, value: XiangqiPiece) => { board[(9 - row) * 9 + column] = value }
  for (const column of [0, 2, 4, 6, 8]) at(column, 6, piece('r', 'P'))
  at(1, 7, piece('r', 'C')); at(7, 7, piece('r', 'C'))
  at(0, 9, piece('r', 'R')); at(8, 9, piece('r', 'R'))
  at(1, 9, piece('r', 'N')); at(7, 9, piece('r', 'N'))
  at(2, 9, piece('r', 'B')); at(6, 9, piece('r', 'B'))
  at(3, 9, piece('r', 'A')); at(5, 9, piece('r', 'A'))
  at(4, 9, piece('r', 'K'))
  for (const column of [0, 2, 4, 6, 8]) at(column, 3, piece('b', 'P'))
  at(1, 2, piece('b', 'C')); at(7, 2, piece('b', 'C'))
  at(0, 0, piece('b', 'R')); at(8, 0, piece('b', 'R'))
  at(1, 0, piece('b', 'N')); at(7, 0, piece('b', 'N'))
  at(2, 0, piece('b', 'B')); at(6, 0, piece('b', 'B'))
  at(3, 0, piece('b', 'A')); at(5, 0, piece('b', 'A'))
  at(4, 0, piece('b', 'K'))
  return board
}

export function XiangqiSkinPreview({ skin, compact = false }: { skin: XiangqiSkin; compact?: boolean }) {
  const board = useMemo(buildPreview, [])
  const [event, setEvent] = useState<PreviewEvent | null>(null)
  const sequence = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const trigger = (kind: PreviewEvent['kind']) => {
    if (timer.current) clearTimeout(timer.current)
    setEvent({ kind, key: ++sequence.current })
    playXiangqiSound(kind === 'move' ? 'move' : kind === 'finish' ? 'lost' : kind === 'capture' ? 'capture' : 'check', skin)
    timer.current = setTimeout(() => setEvent(null), kind === 'finish' ? 1800 : 1500)
  }
  const impact: XiangqiImpact | null = event ? {
    id: String(event.key), square: event.kind === 'finish' ? 85 : event.kind === 'move' ? 22 : 31,
    color: event.kind === 'capture' ? 'b' : 'r',
    role: event.kind === 'finish' ? 'K' : event.kind === 'capture' ? 'P' : 'K',
    kind: event.kind === 'finish' ? 'checkmate' : event.kind,
    finishing: event.kind === 'finish', check: event.kind !== 'move'
  } : null
  return <XiangqiSkinProvider skin={skin}>
    <section className={`xq-skin-preview ${xiangqiSkinClasses(skin)}`} style={xiangqiSkinStyle(skin)} aria-label="Xem trước skin cờ tướng">
      <span className="preview-caption"><span /> Xem trước Thủy Mặc</span>
      <div className="xq-skin-preview-stage">
        <div className="xq-skin-preview-seats" aria-hidden="true">
          {[{ color: 'b', label: 'Đen', active: false }, { color: 'r', label: 'Đỏ', active: true }].map(seat => <div key={seat.color} className={`xq-skin-preview-card xq-${seat.color} ${seat.active ? 'is-active' : ''}`}>
            <span className="xq-skin-preview-avatar">{seat.color === 'r' ? '帥' : '將'}{seat.color === 'r' && <Crown size={12} />}</span>
            <div><strong>{seat.color === 'r' ? 'Kỳ thủ của bạn' : 'Đối thủ'}</strong><small>{seat.label} · {seat.active ? 'Lượt của bạn' : 'Đang chờ'}</small></div>
            <b>{seat.active ? '04:57' : '05:00'}</b>
          </div>)}
        </div>
        <div className="xq-skin-preview-board">
          <XiangqiBoard board={board} side="r" last={event?.kind === 'move' ? { from: 'b2', to: 'c2' } : undefined} impact={impact} />
        </div>
      </div>
      {!compact && <div className="preview-controls">
        <button type="button" onClick={() => trigger('move')}><Play size={13} />Thử nước đi</button>
        <button type="button" onClick={() => trigger('capture')}><Sparkles size={13} />Thử ăn quân</button>
        <button type="button" onClick={() => trigger('check')}>Thử chiếu tướng</button>
        <button type="button" onClick={() => trigger('finish')}><Crown size={13} />Thử kết liễu</button>
        <button type="button" onClick={() => playXiangqiSound('capture', skin)}><Volume2 size={14} />Nghe âm thanh</button>
      </div>}
    </section>
  </XiangqiSkinProvider>
}
