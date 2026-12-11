import type { ActiveRoom } from '@multigame/contracts'
import { Trophy } from 'lucide-react'

export function MatchScoreboard({ room }: { room: ActiveRoom }) {
  const score = room.matchScore
  const players = score?.game === room.game ? score.players : room.players.map(player => ({ ...player, wins: 0 }))
  if (room.game === 'PICTIONARY' || players.length !== 2) return null
  return (
    <section className="match-scoreboard" aria-label="Bảng tỉ số trận đấu">
      <div className="scoreboard-caption"><Trophy size={14} /><span>TỈ SỐ TRẬN ĐẤU</span></div>
      <div className="scoreboard-score" aria-live="polite" aria-atomic="true">
        <span title={players[0].nickname}>{players[0].nickname}</span>
        <strong>{players[0].wins}</strong><b>:</b><strong>{players[1].wins}</strong>
        <span title={players[1].nickname}>{players[1].nickname}</span>
      </div>
      <small>{score?.completed ?? 0} ván đã đấu · {score?.draws ?? 0} ván hòa</small>
    </section>
  )
}
