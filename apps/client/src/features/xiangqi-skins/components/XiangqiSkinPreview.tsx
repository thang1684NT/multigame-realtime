import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock3, Crown, Play, Sparkles, Timer, Volume2 } from 'lucide-react'
import type { XiangqiPiece } from '@multigame/contracts/xiangqi'
import type { XiangqiImpact } from '../../../games/xiangqi/xiangqi-effects'
import { XiangqiBoard } from '../../../games/xiangqi/XiangqiBoard'
import { mediaUrl } from '../../../utils/media'
import { playXiangqiSound } from '../audio'
import { XiangqiSkinProvider } from '../context'
import { xiangqiPieceImage, xiangqiSkinClasses, xiangqiSkinStyle, type XiangqiSkin } from '../resolve'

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

const SEATS = [
  { color: 'r' as const, sideLabel: 'Đỏ', glyph: '帥', active: true },
  { color: 'b' as const, sideLabel: 'Đen', glyph: '將', active: false }
]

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
  // Same stage layout as the chess preview: player cards either side of the board.
  return <XiangqiSkinProvider skin={skin}>
    <section className={`skin-preview xq-skin-preview ${compact ? 'compact' : ''} ${xiangqiSkinClasses(skin)}`} style={xiangqiSkinStyle(skin)} aria-label="Xem trước skin trên bàn cờ">
      <span className="preview-caption"><span /> Xem trước bộ sưu tập</span>
      <div className="skin-preview-stage">
        {SEATS.map((seat, index) => {
          const generalImage = xiangqiPieceImage(skin, seat.color, 'K')
          const capturedImage = xiangqiPieceImage(skin, seat.color === 'r' ? 'b' : 'r', 'P')
          return <div className={`preview-player preview-player-${index}`} key={seat.color}>
            {skin.playerFrameImage && <span className="preview-player-ornament" style={{ backgroundImage: `url("${mediaUrl(skin.playerFrameImage)}")` }} aria-hidden="true" />}
            <div className="preview-identity"><div className="preview-avatar">
              {generalImage ? <img className="xq-preview-piece" src={generalImage} alt="" /> : seat.glyph}
              {seat.active && <Crown size={16} />}
            </div>
              <div><strong>{index ? 'Xiangqi Black' : 'Xiangqi Red'}</strong><small><i /> {seat.active ? 'Bạn' : 'Đối thủ'} · {seat.sideLabel}</small></div></div>
            <span className={`preview-turn-label ${seat.active ? 'is-active' : ''}`}>{seat.active ? 'Lượt của bạn' : 'Đang chờ lượt'}</span>
            <div className="preview-clock"><Clock3 size={16} />{seat.active ? '4:57' : '5:00'}</div>
            <small className="preview-turn-time"><Timer size={13} />30s / lượt</small>
            {seat.active && <div className="preview-progress"><i /></div>}
            <div className="preview-captured-heading"><small>Quân đã ăn</small><b>1</b></div>
            <div className="preview-captured">{capturedImage ? <img className="xq-preview-captured-piece" src={capturedImage} alt="" /> : <span className="xq-preview-captured-glyph">{seat.color === 'r' ? '卒' : '兵'}</span>}</div>
          </div>
        })}
        <div className="skin-preview-board-surround xq-skin-preview-board">
          <XiangqiBoard board={board} side="r" last={event?.kind === 'move' ? { from: 'b2', to: 'c2' } : undefined} impact={impact} />
        </div>
      </div>
      {!compact && <div className="preview-controls">
        <button type="button" onClick={() => trigger('move')}><Play size={13} />Thử nước đi</button>
        <button type="button" onClick={() => trigger('capture')}><Sparkles size={13} />Thử ăn quân</button>
        <button type="button" onClick={() => trigger('check')} aria-pressed={event?.kind === 'check'}>Thử chiếu tướng</button>
        <button type="button" onClick={() => trigger('finish')}><Crown size={13} />Thử kết liễu</button>
        <button type="button" onClick={() => playXiangqiSound('capture', skin)}><Volume2 size={14} />Nghe âm thanh</button>
      </div>}
    </section>
  </XiangqiSkinProvider>
}
