import type { ActiveRoom } from '@multigame/contracts'
import type { UnoPublicState } from '@multigame/contracts/uno'
import { ArrowLeft, Check, LogOut, RotateCcw, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/common/Avatar'
import { mediaUrl } from '../../utils/media'
import { UnoRankBadge } from './UnoRank'
import { gameHubPath } from '../../lib/game-navigation'
import type { UnoSkinConfig } from './skin'

const PLACE_LABEL = ['Vô địch', 'Á quân', 'Hạng ba', 'Hạng tư', 'Hạng năm', 'Hạng sáu']

export function UnoResult({
  room,
  skin,
  state,
  selfSocketId,
  busy,
  onReady,
  onStart,
  onLeave,
  onDismiss
}: {
  room: ActiveRoom
  skin: UnoSkinConfig
  state: UnoPublicState
  selfSocketId: string
  busy: boolean
  onReady: () => void
  onStart: () => void
  onLeave: () => void
  onDismiss: () => void
}) {
  const self = room.players.find(player => player.socketId === selfSocketId)
  const host = room.hostSocketId === selfSocketId
  const winnerId = state.winnerSocketId
  const winner = state.seats.find(seat => seat.socketId === winnerId)
  const iWon = Boolean(winnerId && winnerId === selfSocketId)
  const allReady = room.players.every(player => player.ready || player.isBot)
  const placements = [...(state.placements ?? [])].sort((a, b) => a.place - b.place)
  const rating = room.ratingResults?.find(result => result.socketId === selfSocketId)
  const delta = rating ? rating.after - rating.before : 0
  return (
    <div className="uno-result-overlay" role="dialog" aria-modal="false" aria-labelledby="uno-result-title">
      <div className={`uno-result-panel ${iWon ? 'is-win' : 'is-loss'}`}>
        <button type="button" className="uno-result-close" aria-label="Xem lại bàn chơi" onClick={onDismiss}>
          <X size={18} />
        </button>
        <img className="uno-result-banner" src={iWon ? skin.ui.bannerWin : skin.ui.bannerLose} alt="" aria-hidden="true" />
        <p className="uno-result-eyebrow">Ván đấu kết thúc</p>
        <h2 id="uno-result-title">
          {iWon ? 'Bạn thắng ván này!' : `${winner?.nickname ?? 'Người chơi'} thắng ván!`}
        </h2>
        <p className="uno-result-sub">
          {iWon ? 'Hết bài trước và không quên hô MỘT!.' : self ? 'Chơi lại ván nữa để phục thù nhé.' : 'Bạn đang xem ván đấu.'}
          {state.awardPoints > 0 && <span> · {state.awardPoints} điểm thưởng</span>}
        </p>

        {rating && (
          <div className="uno-result-rating">
            <UnoRankBadge rating={rating.after} placementPlayed={rating.placementPlayed} />
            <div>
              <span>Elo MỘT!</span>
              <strong>{rating.after}</strong>
              <small>{rating.before} → {rating.after}</small>
            </div>
            <b className={delta >= 0 ? 'is-positive' : 'is-negative'}>{delta >= 0 ? '+' : ''}{delta}</b>
          </div>
        )}

        <ol className="uno-result-places" aria-label="Thứ hạng cuối ván">
          {placements.map(placement => {
            const seat = state.seats.find(item => item.socketId === placement.socketId)
            const player = room.players.find(item => item.socketId === placement.socketId)
            return (
              <li key={placement.socketId} className={placement.socketId === selfSocketId ? 'is-self' : ''}>
                <span className={`uno-result-medal place-${placement.place}`}>{placement.place}</span>
                <Avatar name={seat?.nickname ?? placement.socketId} src={mediaUrl(player?.avatarPath)} small />
                <span className="uno-result-name">
                  <strong>{seat?.nickname ?? placement.socketId}</strong>
                  <small>{PLACE_LABEL[placement.place - 1] ?? `Hạng ${placement.place}`}</small>
                </span>
                <span className="uno-result-points">{placement.handPoints} điểm trên tay</span>
              </li>
            )
          })}
        </ol>

        <div className="uno-result-actions">
          {self && (
            <button type="button" className={`uno-btn ${self.ready ? 'is-quiet' : 'is-primary'}`} disabled={busy} onClick={onReady}>
              {self.ready ? <Check size={17} /> : <RotateCcw size={17} />}
              {self.ready ? 'Đã sẵn sàng chơi lại' : 'Chơi lại ván nữa'}
            </button>
          )}
          {host && (
            <button type="button" className="uno-btn is-lime" disabled={busy || !allReady} onClick={onStart}
              title={allReady ? undefined : 'Chờ mọi người sẵn sàng.'}>
            Bắt đầu ván mới
            </button>
          )}
          <Link className="uno-btn is-quiet" to={gameHubPath(room)}>
            <ArrowLeft size={17} />Về sảnh MỘT!
          </Link>
          {self && (
            <button type="button" className="uno-btn is-ghost" disabled={busy} onClick={onLeave}>
              <LogOut size={16} />Rời bàn
            </button>
          )}
        </div>
        {host && !allReady && <p className="uno-result-note">Chờ tất cả người chơi bấm sẵn sàng để chia ván mới.</p>}
      </div>
    </div>
  )
}
