import type { ActiveRoom } from '@multigame/contracts'
import { Check, Clock3 } from 'lucide-react'

export function isReadyToRematch(player: ActiveRoom['players'][number]) {
  return Boolean(player.ready || player.isBot)
}

/** Prominent per-player rematch readiness for casual end-of-match popups. */
export function RematchReadiness({ room, selfSocketId }: { room: ActiveRoom; selfSocketId?: string }) {
  return (
    <div className="rematch-readiness rematch-readiness-prominent" role="status" aria-label="Trạng thái sẵn sàng chơi lại">
      {room.players.map((player) => {
        const ready = isReadyToRematch(player)
        return (
          <span key={player.socketId} className={`rematch-player ${ready ? 'ready' : 'waiting'}`}>
            <span className="rematch-dot" aria-hidden="true">{ready ? <Check size={15} strokeWidth={3} /> : <Clock3 size={14} />}</span>
            <span className="rematch-name">{player.nickname}{player.socketId === selfSocketId ? ' (Bạn)' : ''}</span>
            <strong className="rematch-state">{ready ? 'SẴN SÀNG' : 'CHƯA'}</strong>
          </span>
        )
      })}
    </div>
  )
}
