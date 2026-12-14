import { XIANGQI_GLYPHS, type XiangqiColor, type XiangqiPieceType } from '@multigame/contracts/xiangqi'
import { useXiangqiSkin } from '../../features/xiangqi-skins/context'
import { xiangqiPieceImage } from '../../features/xiangqi-skins/resolve'

export function XiangqiPiece({ color, role, className = '', image }: {
  color: XiangqiColor; role: XiangqiPieceType | null; className?: string; image?: string
}) {
  const skin = useXiangqiSkin()
  const source = image ?? xiangqiPieceImage(skin, color, role)
  return <span className={`xq-piece xq-${color} ${role === null ? 'xq-concealed' : ''} ${source ? 'xq-piece-art' : ''} ${className}`} aria-hidden="true">
    {source
      ? <img className="xq-piece-image" src={source} alt="" draggable={false} />
      : role !== null && <svg className="xq-piece-face" viewBox="0 0 100 100" focusable="false" aria-hidden="true">
        <text x="50" y="50" textAnchor="middle" dominantBaseline="central">{XIANGQI_GLYPHS[color][role]}</text>
      </svg>}
  </span>
}
