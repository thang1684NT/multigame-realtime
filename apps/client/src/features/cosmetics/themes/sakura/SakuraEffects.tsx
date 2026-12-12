import { motion, useReducedMotion } from 'motion/react'
import type { CSSProperties } from 'react'
import { ChessPiece } from '../../../../games/chess/components/ChessPiece'
import './sakura.css'

export function SakuraPetals({ count, spread = 1 }: { count: number; spread?: number }) {
  return <span className="sakura-petals" aria-hidden="true">{Array.from({ length: count }, (_, i) => {
    const angle = i * 2.39996
    return <i key={i} style={{ '--petal-x': `${Math.cos(angle) * (45 + i % 5 * 13) * spread}px`, '--petal-y': `${Math.sin(angle) * (45 + i % 7 * 10) * spread}px`, '--petal-r': `${i * 57}deg`, '--petal-delay': `${i % 6 * 35}ms` } as CSSProperties} />
  })}</span>
}
export function SakuraSeal() {
  return <svg className="sakura-seal" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" /><circle cx="100" cy="100" r="80" strokeDasharray="2 9" /><circle cx="100" cy="100" r="63" />{Array.from({ length: 8 }, (_, i) => <path key={i} d="M100 24 Q126 62 100 100 Q74 62 100 24Z" transform={`rotate(${i * 45} 100 100)`} />)}</svg>
}
export function SakuraCapture({ piece, intensity }: { piece: string; intensity: number }) {
  const reduced = useReducedMotion()
  return <motion.span className="sakura-capture" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: reduced ? .4 : 1.7, times: [0, .1, .65, 1] }}>
    <span className="sakura-impact-light" /><SakuraSeal />
    <motion.span className="sakura-captured-piece" initial={{ opacity: 1, scale: 1 }} animate={reduced ? { opacity: 0 } : { opacity: [1, 1, 0], y: [0, -12, -30], scale: [1, .95, .4], filter: ['blur(0px)', 'blur(0px)', 'blur(6px)'] }} transition={{ duration: 1.05 }}><ChessPiece piece={piece} /></motion.span>
    {!reduced && <SakuraPetals count={Math.round(22 * intensity)} />}
    <span className="sakura-capture-trail" />
  </motion.span>
}
export function SakuraFinisher({ x, y, reason, intensity }: { x: number; y: number; reason: string | null; intensity: number }) {
  const reduced = useReducedMotion(), mate = reason === 'CHECKMATE'
  return <motion.div className={`sakura-finisher ${reduced ? 'reduced' : ''}`} aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 3, times: [0, .1, .8, 1] }}>
    <div className="sakura-moon-haze" />
    <div className="sakura-finisher-origin" style={{ left: `${x}%`, top: `${y}%` }}><span className="sakura-moonbeam" /><SakuraSeal />{!reduced && <SakuraPetals count={Math.round(38 * intensity)} spread={2.4} />}</div>
    <motion.div className="sakura-finisher-title" initial={{ opacity: 0, y: reduced ? 0 : 16, scale: reduced ? 1 : .9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: .45, duration: .5 }}><span>SAKURA · DẠ NGUYỆT</span><strong>{mate ? 'CHIẾU HẾT' : 'VÁN CỜ KHÉP LẠI'}</strong><small>{mate ? 'Nguyệt hoa phong ấn' : reason === 'TIMEOUT' ? 'Thời khắc đã tận' : reason === 'RESIGN' ? 'Hạ cờ dưới ánh trăng' : 'Hoa rơi, cuộc đấu kết thúc'}</small></motion.div>
  </motion.div>
}
