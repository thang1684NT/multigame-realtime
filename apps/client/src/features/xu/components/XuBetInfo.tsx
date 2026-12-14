import { Coins } from 'lucide-react'
import type { ActiveRoom } from '@multigame/contracts'
import { formatCompactCoins, XU_MIN_STAKE } from '../hooks'

/** The table's stake, shown once in the room header info (ranked/bot-practice rooms are free). */
export function RoomStakeChip({ room }: { room: ActiveRoom }) {
  if (room.game === 'PICTIONARY' || room.game === 'MEONO') return null
  if (room.settings?.mode === 'RANKED') return <span className="xu-bet-badge ranked">Đấu hạng · Miễn phí</span>
  if (room.settings?.botPractice) return <span className="xu-bet-badge">Phòng tập luyện · Miễn phí</span>
  if (room.game === 'UNO' && ((room.unoState?.seats.length ?? room.players.length) > 2 || !room.settings?.xuStake))
    return <span className="xu-bet-badge">Bàn nhiều người · Miễn phí</span>
  const stake = room.settings?.xuStake ?? XU_MIN_STAKE
  return (
    <span className="xu-bet-badge accepted" aria-label={`Mức cược ${stake} Xu mỗi người`}>
      <Coins size={13} />Cược: {formatCompactCoins(stake)} Xu/người
    </span>
  )
}

/** Net Xu movement for this player in a finished casual match (null when the match was free). */
export function xuResultDelta(room: ActiveRoom, socketId?: string): string | null {
  if (!socketId || room.game === 'PICTIONARY' || room.settings?.mode === 'RANKED' || room.settings?.botPractice) return null
  if (!room.players.some(player => player.socketId === socketId)) return null
  const state = room.caroState ?? room.chessState ?? room.xiangqiState
  if (!state?.winner) return null
  const stake = room.settings?.xuStake ?? XU_MIN_STAKE
  if (stake < XU_MIN_STAKE) return null
  if (state.winner === 'DRAW') return `Hoàn ${formatCompactCoins(stake)} Xu đã đặt`
  const winnerSocket = (state.players as Record<string, { socketId: string }>)[state.winner]?.socketId
  if (winnerSocket === socketId) {
    const payout = stake * 2 - Math.floor(stake * 2 * 0.05)
    return `+${formatCompactCoins(payout)} Xu thắng cược`
  }
  return `−${formatCompactCoins(stake)} Xu thua cược`
}
