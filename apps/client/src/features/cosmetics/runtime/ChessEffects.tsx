import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChessPiece } from '../../../games/chess/components/ChessPiece'
import { SakuraCapture, SakuraFinisher } from '../themes/sakura/SakuraEffects'
import { SakuraCheckBanner } from '../themes/sakura/SakuraCheckBanner'
import type { CaptureEvent, FinishEvent, SkinEffects } from './registry'
import './effects.css'

export function CaptureEffect({ event, effects }: { event: CaptureEvent; effects: SkinEffects }) {
  if (effects.capture === 'sakura-blossom') return <SakuraCapture key={event.key} piece={event.piece} intensity={effects.intensity} />
  return <span className="capture-burst" key={event.key} aria-hidden="true"><ChessPiece piece={event.piece} /><i /><i /><i /><i /></span>
}
export function FinishEffect({ event, effects, flipped = false }: { event: FinishEvent | null; effects: SkinEffects; flipped?: boolean }) {
  if (!event || effects.finisher !== 'sakura-moonfall') return null
  const col = 'abcdefgh'.indexOf(event.square[0]), row = 8 - Number(event.square[1])
  return <SakuraFinisher key={event.key} x={((flipped ? 7 - col : col) + .5) * 12.5} y={((flipped ? 7 - row : row) + .5) * 12.5} reason={event.reason} intensity={effects.intensity} />
}
export function ChessAnnouncements({ check, capture, effects }: { check: boolean; capture: CaptureEvent | null; effects: SkinEffects }) {
  const reduced = useReducedMotion(), sakura = effects.announcement === 'sakura-scroll'
  return <div className={`skin-announcements ${sakura ? 'sakura-announcements' : ''}`}>
    <AnimatePresence initial={false}>
      {check && (sakura ? <SakuraCheckBanner key="check" /> : <motion.div key="check" className="skin-check-banner" role="status" initial={{ opacity: 0, y: reduced ? 0 : -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><span aria-hidden="true">♚</span><strong>CHIẾU TƯỚNG!</strong><span aria-hidden="true">♚</span></motion.div>)}
      {capture && <motion.div key={capture.key} className="skin-capture-banner" role="status" initial={{ opacity: 0, y: reduced ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><small>{sakura ? 'HOA LẠC · PHONG ẤN' : 'ĂN QUÂN'}</small><strong>ĐÃ ĂN {capture.name.toLocaleUpperCase('vi')}</strong></motion.div>}
    </AnimatePresence>
  </div>
}
