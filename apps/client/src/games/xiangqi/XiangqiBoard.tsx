import { XIANGQI_PIECE_NAMES, type XiangqiPiece, type XiangqiColor } from '@multigame/contracts/xiangqi'
import { squareName } from '@multigame/xiangqi-rules'
import { useXiangqiSkin } from '../../features/xiangqi-skins/context'
import { xiangqiSkinClasses, xiangqiSkinStyle } from '../../features/xiangqi-skins/resolve'
import { XiangqiPiece as Piece } from './XiangqiPiece'
import { XiangqiEffects } from './components/XiangqiEffects'
import type { XiangqiImpact } from './xiangqi-effects'

export function XiangqiBoard({ board, side = 'r', selected = -1, legal = [], last, check, turn,
  onSquare, disabled = false, ply = 0, impact = null }: {
  board: Array<XiangqiPiece | null>; side?: XiangqiColor; selected?: number; legal?: number[]
  last?: { from: string; to: string }; check?: boolean; turn?: XiangqiColor
  onSquare?: (index: number) => void; disabled?: boolean; ply?: number
  impact?: XiangqiImpact | null
}) {
  const skin = useXiangqiSkin()
  return <div className={`xq-frame ${xiangqiSkinClasses(skin)}`} style={xiangqiSkinStyle(skin)}>
    <div className="xq-board" role="grid" aria-label="Bàn cờ tướng 9 cột 10 hàng">
      {!skin.gridImage && <svg className="xq-lines" viewBox="0 0 900 1000" aria-hidden="true">
        <rect x="42" y="42" width="816" height="916" className="xq-outer-line" />
        {Array.from({ length: 10 }, (_, i) => <path key={'h' + i} d={`M50 ${50 + i * 100}H850`} />)}
        {Array.from({ length: 9 }, (_, i) => <path key={'v' + i} d={i === 0 || i === 8
          ? `M${50 + i * 100} 50V950` : `M${50 + i * 100} 50V450M${50 + i * 100} 550V950`} />)}
        <path d="M350 50L550 250M550 50L350 250M350 750L550 950M550 750L350 950" />
        <text x="245" y="514" className="xq-river">楚 河</text>
        <text x="655" y="514" className="xq-river">漢 界</text>
        {[2, 3, 6, 7].flatMap(rank => (rank === 2 || rank === 7 ? [1, 7] : [0, 2, 4, 6, 8]).map(file =>
          <g key={`${rank}-${file}`} transform={`translate(${50 + file * 100} ${50 + rank * 100})`}>
            {file > 0 && <path d="M-12 -28V-12H-28M-12 28V12H-28" />}
            {file < 8 && <path d="M12 -28V-12H28M12 28V12H28" />}
          </g>))}
      </svg>}
      {Array.from({ length: 90 }, (_, display) => {
        const normal = (9 - Math.floor(display / 9)) * 9 + display % 9
        const index = side === 'b' ? 89 - normal : normal
        const piece = board[index], square = squareName(index)
        const struck = impact?.square === index && (impact.kind === 'capture' || impact.kind === 'checkmate')
        return <button key={square} type="button" role="gridcell"
          className={`xq-point ${selected === index ? 'xq-selected' : ''} ${legal.includes(index) ? 'xq-legal' : ''} ${last?.from === square || last?.to === square ? 'xq-last' : ''} ${check && piece?.role === 'K' && piece.color === turn ? 'xq-check' : ''} ${struck ? impact?.finishing ? 'xq-finish-target' : 'xq-impact-target' : ''}`}
          aria-label={`${square}${piece ? ` ${piece.revealed ? XIANGQI_PIECE_NAMES[piece.role] : 'Quân úp'} ${piece.color === 'r' ? 'đỏ' : 'đen'}` : ' trống'}`}
          aria-selected={selected === index} disabled={disabled || !onSquare}
          onClick={() => onSquare?.(index)}>
          {piece && <Piece key={`${piece.color}-${piece.role}-${piece.revealed}-${last?.to === square ? ply : ''}`}
            color={piece.color} role={piece.revealed ? piece.role : null} className={last?.to === square ? 'xq-arrived' : ''} />}
        </button>
      })}
      <XiangqiEffects impact={impact} side={side} />
    </div>
  </div>
}
