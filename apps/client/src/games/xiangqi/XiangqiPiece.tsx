import { XIANGQI_GLYPHS, type XiangqiColor, type XiangqiPieceType } from '@multigame/contracts/xiangqi'

export function XiangqiPiece({ color, role, className = '' }: { color: XiangqiColor; role: XiangqiPieceType | null; className?: string }) {
  return <span className={`xq-piece xq-${color} ${role === null ? 'xq-concealed' : ''} ${className}`} aria-hidden="true">
    {role !== null && <svg className="xq-piece-face" viewBox="0 0 100 100" focusable="false" aria-hidden="true">
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central">{XIANGQI_GLYPHS[color][role]}</text>
    </svg>}
  </span>
}
