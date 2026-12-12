import type { CSSProperties } from 'react'
import { XIANGQI_PIECE_NAMES, type XiangqiColor } from '@multigame/contracts/xiangqi'
import { XiangqiPiece } from '../XiangqiPiece'
import type { XiangqiImpact } from '../xiangqi-effects'

export function XiangqiEffects({ impact, side }: { impact: XiangqiImpact | null; side: XiangqiColor }) {
  if (!impact) return null
  const square = side === 'b' ? 89 - impact.square : impact.square
  const style = { left: `${square % 9 / 9 * 100}%`, top: `${(9 - Math.floor(square / 9)) / 10 * 100}%` }
  const title = impact.kind === 'check' ? 'CHIẾU TƯỚNG' : impact.role ? `ĂN ${XIANGQI_PIECE_NAMES[impact.role].toLocaleUpperCase('vi')}` : 'ĂN QUÂN ÚP'
  return <div key={impact.id} className={`xq-impact-layer ${impact.finishing ? 'xq-finishing' : ''}`} aria-hidden="true">
    {!impact.finishing && <div className={`xq-move-title ${impact.kind === 'check' ? 'xq-check-title' : 'xq-capture-title'}`}><strong>{title}</strong>{impact.kind === 'capture' && impact.check && <span>CHIẾU TƯỚNG</span>}</div>}
    {impact.finishing && <><div className="xq-finish-vignette" /><div className="xq-finish-title"><span>一招定局</span><strong>CHIẾU HẾT</strong><i /></div></>}
    {impact.kind === 'check' ? <div className="xq-check-impact" style={style}><div className="xq-check-pulse" /></div> : <div className="xq-impact" style={style}>
      <div className="xq-impact-ring" />
      <div className="xq-shard xq-shard-left"><XiangqiPiece color={impact.color} role={impact.role} /></div>
      <div className="xq-shard xq-shard-right"><XiangqiPiece color={impact.color} role={impact.role} /></div>
      <svg className="xq-slash" viewBox="0 0 200 200"><path className="xq-slash-glow" d="M26 180Q95 90 181 20" /><path className="xq-slash-edge" d="M26 180Q95 90 181 20" />{impact.finishing && <path className="xq-slash-cross" d="M22 30Q112 100 178 174" />}</svg>
      <div className="xq-sparks">{Array.from({ length: impact.finishing ? 16 : 10 }, (_, index) => <i key={index} style={{ '--spark-angle': `${index * 137.5}deg`, '--spark-travel': `${140 + index % 4 * 55}%`, '--spark-delay': `${index % 3 * 25}ms` } as CSSProperties} />)}</div>
    </div>}
  </div>
}
