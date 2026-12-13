import { Coins } from 'lucide-react'
import type { ActiveRoom, PlayerInfo } from '@multigame/contracts'
import { formatCompactCoins } from '../hooks'

/**
 * Per-player stake badge shown on the table instead of Elo:
 * how much Xu this player has escrowed for the current casual match.
 */
export function XuBetBadge({ room, player }: { room: ActiveRoom; player: PlayerInfo }) {
  if (room.game === 'PICTIONARY') return null
  if (player.isBot) return <span className="xu-bet-badge bot">Bot luyện tập</span>
  if (room.settings?.mode === 'RANKED') return <span className="xu-bet-badge ranked">Đấu hạng</span>
  const stake = room.settings?.xuStake ?? 200
  const acceptedBy = room.settings?.xuAcceptedBy ?? []
  const state = room.caroState ?? room.chessState ?? room.xiangqiState
  const inActiveMatch = Boolean(state && !state.winner)
  const accepted = inActiveMatch || (player.accountId !== undefined && acceptedBy.includes(player.accountId))
  return (
    <span
      className={`xu-bet-badge${accepted ? ' accepted' : ''}`}
      aria-label={accepted ? `${player.nickname} đã cược ${stake} Xu` : `${player.nickname} chưa đặt Xu, mức cược ${stake} Xu`}
      title={accepted ? `Đã đặt ${stake} Xu` : `Chưa đặt Xu (mức ${stake} Xu)`}
    >
      <Coins size={13} />
      {accepted ? `Xu cược ${formatCompactCoins(stake)}` : `Chưa đặt · ${formatCompactCoins(stake)}`}
    </span>
  )
}
