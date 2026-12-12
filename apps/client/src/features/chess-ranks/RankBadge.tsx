import { chessRank } from '@multigame/contracts/chess'
import { Crown, Diamond, Gem, Medal, Shield, Sparkles, Star, Trophy } from 'lucide-react'
import { useId } from 'react'
import { ChessPiece } from '../../games/chess/components/ChessPiece'
const icons = [Shield, Medal, Star, Gem, Diamond, Crown, Trophy, Sparkles]
const keys = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster', 'elite']

export function RankBadge({ rating, placementPlayed = 10, compact = false, featured = false }: {
  rating: number; placementPlayed?: number; compact?: boolean; featured?: boolean
}) {
  const gradientId = useId()
  const rank = chessRank(rating), provisional = placementPlayed < 10
  const Icon = provisional ? Shield : icons[keys.indexOf(rank.key)]
  return <span className={`rank-badge rank-${provisional ? 'unrated' : rank.key} ${compact ? 'compact' : ''} ${featured ? 'featured' : ''}`}>
    <span className="rank-emblem" aria-hidden="true">{featured && <svg className="rank-crest" viewBox="0 0 180 180" fill="none">
      <defs><linearGradient id={gradientId} x1="45" y1="25" x2="135" y2="157" gradientUnits="userSpaceOnUse"><stop stopColor="currentColor" /><stop offset="0.5" stopColor="currentColor" stopOpacity="0.4" /><stop offset="1" stopColor="currentColor" /></linearGradient></defs>
      <path d="M43 131C18 107 20 72 37 49M137 131C162 107 160 72 143 49" stroke="currentColor" strokeWidth="2" opacity="0.5" />
      <g fill="currentColor" opacity="0.65"><path d="M35 111C18 108 16 95 17 91C31 94 36 101 35 111ZM30 91C16 85 16 72 19 68C31 76 34 83 30 91ZM33 70C23 60 27 49 32 44C40 55 39 64 33 70ZM40 53C33 40 40 32 45 28C50 41 46 49 40 53ZM43 128C26 130 19 120 17 115C32 113 40 118 43 128Z" /><path d="M145 111C162 108 164 95 163 91C149 94 144 101 145 111ZM150 91C164 85 164 72 161 68C149 76 146 83 150 91ZM147 70C157 60 153 49 148 44C140 55 141 64 147 70ZM140 53C147 40 140 32 135 28C130 41 134 49 140 53ZM137 128C154 130 161 120 163 115C148 113 140 118 137 128Z" /></g>
      <path d="M90 19L139 41V88C139 120 116 143 90 158C64 143 41 120 41 88V41L90 19Z" fill={provisional ? 'var(--panel)' : 'var(--ranked-crest-base)'} stroke={`url(#${gradientId})`} strokeWidth="3" />
      <path d="M90 28L131 47V88C131 113 113 135 90 149C67 135 49 113 49 88V47L90 28Z" fill={`url(#${gradientId})`} fillOpacity="0.14" stroke="currentColor" strokeOpacity="0.35" />
      <path d="M90 29V149L49 88V47L90 29Z" fill="currentColor" opacity="0.06" />
      <path d="M67 39L90 29L113 39M71 132L90 145L109 132" stroke="currentColor" strokeWidth="2" opacity="0.8" />
      <path d="M90 5L94 11L90 17L86 11L90 5ZM90 161L95 168L90 175L85 168L90 161Z" fill="currentColor" />
      {provisional ? <><path d="M58 114H122L115 129H65L58 114Z" fill="var(--panel)" stroke="currentColor" strokeOpacity="0.5" /><path d="M78 121H102" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></> : <><path d="M23 116L45 109L90 117L135 109L157 116L149 136L128 129L90 138L52 129L31 136L23 116Z" fill="var(--ranked-crest-ribbon)" stroke="currentColor" strokeOpacity="0.6" /><path d="M52 123L90 131L128 123" stroke="currentColor" strokeWidth="2" strokeOpacity="0.6" /></>}
    </svg>}{featured && !provisional ? <span className="rank-crest-piece"><ChessPiece piece="N" /></span> : <Icon className={featured ? 'rank-crest-icon' : undefined} size={compact ? 17 : 28} />}{!featured && <i />}</span>
    <span><strong>{provisional ? 'Chưa xếp hạng' : rank.label}</strong>
      {!compact && <small>{provisional ? `Phân hạng ${placementPlayed}/10 trận` : `${rank.name} · ${rating} Elo`}</small>}
    </span>
  </span>
}
