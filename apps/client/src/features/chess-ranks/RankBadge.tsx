import { chessRank } from '@multigame/contracts/chess'
import { Shield } from 'lucide-react'

const keys = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster', 'elite']
const rankIcons = ['01-dong', '02-bac', '03-vang', '04-bach-kim', '05-kim-cuong', '06-cao-thu', '07-dai-kien-tuong', '08-tinh-anh']

export function RankBadge({ rating, placementPlayed = 10, compact = false, featured = false }: {
  rating: number; placementPlayed?: number; compact?: boolean; featured?: boolean
}) {
  const rank = chessRank(rating), provisional = placementPlayed < 10
  const index = keys.indexOf(rank.key)
  return <span className={`rank-badge rank-${provisional ? 'unrated' : rank.key} ${compact ? 'compact' : ''} ${featured ? 'featured' : ''}`}>
    <span className={`rank-emblem ${provisional ? 'is-provisional' : 'has-rank-icon'}`} aria-hidden="true">
      {provisional
        ? <Shield size={compact ? 17 : 28} />
        : <img className="rank-badge-icon" src={`/artwork/chess/ranks/${rankIcons[index] ?? rankIcons[0]}.webp`} width="512" height="512" alt="" decoding="async" />}
      {provisional && !featured && <i />}
    </span>
    <span><strong>{provisional ? 'Chưa xếp hạng' : rank.label}</strong>
      {!compact && <small>{provisional ? `Phân hạng ${placementPlayed}/10 trận` : `${rank.name} · ${rating} Elo`}</small>}
    </span>
  </span>
}
