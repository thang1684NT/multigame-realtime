import type { CSSProperties } from 'react'
import type { XiangqiColor } from '@multigame/contracts/xiangqi'
import { captureCaption, checkCaption, mateCaption } from '../../../features/xiangqi-skins/captions'
import { useXiangqiSkin } from '../../../features/xiangqi-skins/context'
import { XiangqiInkSprite } from '../../../features/xiangqi-skins/components/XiangqiInkSprite'
import { XiangqiPiece } from '../XiangqiPiece'
import type { XiangqiImpact } from '../xiangqi-effects'

/**
 * Sprite ink plays above the pieces in multiply blend (the glyph stays readable
 * through the wash) while the calligraphy banner stays on top. Sprite scale
 * accounts for the atlas: ring art spans at most ~0.8 of a frame, so the element
 * must be several cells wide for ink to clear the piece disc.
 */
export function XiangqiEffects({ impact, side }: { impact: XiangqiImpact | null; side: XiangqiColor }) {
  const skin = useXiangqiSkin()
  if (!impact) return null
  const square = side === 'b' ? 89 - impact.square : impact.square
  const style = { left: `${square % 9 / 9 * 100}%`, top: `${(9 - Math.floor(square / 9)) / 10 * 100}%` }
  const ink = skin.active
  if (impact.kind === 'move') {
    if (!skin.moveSprite) return null
    return <div key={impact.id} className="xq-effect-layer xq-sprite-layer" aria-hidden="true">
      <XiangqiInkSprite src={skin.moveSprite} square={square} duration={1100} scale={2.4} className="xq-sprite-move" />
    </div>
  }
  const title = impact.kind === 'check' ? checkCaption() : impact.finishing ? mateCaption() : captureCaption(impact.role)
  const sprite = impact.kind === 'check' ? undefined : impact.finishing || impact.kind === 'capture' ? skin.captureSprite : undefined
  return <>
    <div key={`effect:${impact.id}`} className={`xq-effect-layer ${sprite ? 'xq-sprite-layer' : ''} ${impact.finishing ? 'xq-finishing' : ''}`} aria-hidden="true">
      {sprite
        ? <>
            <XiangqiInkSprite src={sprite} square={square} duration={impact.finishing ? 1500 : 1200} frames={64} scale={impact.finishing ? 4.2 : 3.4} className="xq-sprite-capture" />
            {/* Capture ink is sparse (about 7% coverage mid-animation), so a
                second synchronized pass doubles its effective alpha. */}
            <XiangqiInkSprite src={sprite} square={square} duration={impact.finishing ? 1500 : 1200} frames={64} scale={impact.finishing ? 4.2 : 3.4} className="xq-sprite-capture" />
          </>
        : impact.kind === 'check'
          ? <div className="xq-check-impact" style={style}><div className={`xq-check-pulse ${ink ? 'xq-ink-pulse' : ''}`} /></div>
          : <div className="xq-impact" style={style}>
            <div className={`xq-impact-ring ${ink ? 'xq-ink-ring' : ''}`} />
            <div className="xq-shard xq-shard-left"><XiangqiPiece color={impact.color} role={impact.role} /></div>
            <div className="xq-shard xq-shard-right"><XiangqiPiece color={impact.color} role={impact.role} /></div>
            <svg className="xq-slash" viewBox="0 0 200 200"><path className="xq-slash-glow" d="M26 180Q95 90 181 20" /><path className="xq-slash-edge" d="M26 180Q95 90 181 20" />{impact.finishing && <path className="xq-slash-cross" d="M22 30Q112 100 178 174" />}</svg>
            <div className="xq-sparks">{Array.from({ length: impact.finishing ? 16 : 10 }, (_, index) => <i key={index} style={{ '--spark-angle': `${index * 137.5}deg`, '--spark-travel': `${140 + index % 4 * 55}%`, '--spark-delay': `${index % 3 * 25}ms` } as CSSProperties} />)}</div>
          </div>}
    </div>
    <div key={`title:${impact.id}`} className={`xq-announce-layer ${impact.finishing ? 'xq-finishing' : ''}`} aria-hidden="true">
      {!impact.finishing && <div className={`xq-move-title ${impact.kind === 'check' ? 'xq-check-title' : 'xq-capture-title'} ${ink ? 'xq-ink-title' : ''}`}>
        <strong>{title}</strong>{impact.kind === 'capture' && impact.check && <span>CHIẾU TƯỚNG</span>}{ink && <small>THỦY MẶC</small>}
      </div>}
      {impact.finishing && <><div className={`xq-finish-vignette ${ink ? 'xq-ink-vignette' : ''}`} /><div className={`xq-finish-title ${ink ? 'xq-ink-finish' : ''}`}><span>一招定局</span><strong>CHIẾU HẾT</strong><i /></div></>}
    </div>
  </>
}
