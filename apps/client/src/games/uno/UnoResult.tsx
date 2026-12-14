import type { ActiveRoom } from '@multigame/contracts'
import type { UnoPublicState } from '@multigame/contracts/uno'
import { ArrowLeft, Check, LogOut, RotateCcw, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { gameHubPath } from '../../lib/game-navigation'
import { Avatar } from '../../components/common/Avatar'
import { mediaUrl } from '../../utils/media'
import { UnoRankBadge } from './UnoRank'
import { minimumPlayers, nextStake } from './roomRules'
import type { UnoSkinConfig } from './skin'
import { finishText } from './useUnoLog'

const PLACE_LABEL = ['Vô địch', 'Á quân', 'Hạng ba', 'Hạng tư', 'Hạng năm', 'Hạng sáu']

export function UnoResult({
  room,
  skin,
  state,
  selfSocketId,
  busy,
  error,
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
  error?: string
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
  const required = minimumPlayers(room)
  const stake = nextStake(room)
  const rematchNote = room.matchmakingManaged ? 'Về sảnh để tìm trận mới.'
    : room.players.length < required ? `Cần ít nhất ${required} người để chơi lại. Hiện có ${room.players.length} người.` : null
  const allReady = room.players.every(player => player.connected !== false && (player.ready || player.isBot))
  const placements = [...(state.placements ?? [])].sort((a, b) => a.place - b.place)
  const rating = room.ratingResults?.find(result => result.socketId === selfSocketId)
  const delta = rating ? rating.after - rating.before : 0
  return (
    <div className="uno-result-overlay" role="dialog" aria-modal="false" aria-labelledby="uno-result-title"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onDismiss() } }}>
      <div className={`uno-result-panel ${iWon ? 'is-win' : 'is-loss'}`}>
        <button autoFocus type="button" className="uno-result-close" aria-label="Xem lại bàn chơi" onClick={onDismiss}>
          <X size={18} />
        </button>
        {self && winnerId && <img className="uno-result-banner" src={iWon ? skin.ui.bannerWin : skin.ui.bannerLose} alt="" aria-hidden="true" />}
        <p className="uno-result-eyebrow">Ván đấu kết thúc</p>
        <h2 id="uno-result-title">
          {iWon ? 'Bạn thắng ván này!' : winner ? `${winner.nickname} thắng ván!` : 'Ván đã kết thúc'}
        </h2>
        <p className="uno-result-sub">
          {finishText(room.finishReason) ?? (iWon ? 'Bạn đã đánh hết bài trước tiên!' : self ? 'Kết quả của bàn MỘT!' : 'Bạn đang xem ván đấu.')}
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

        {placements.length > 0 ? <ol className="uno-result-places" aria-label="Thứ hạng cuối ván">
          {placements.map(placement => {
            const seat = state.seats.find(item => item.socketId === placement.socketId)
            const player = room.players.find(item => item.socketId === placement.socketId)
            const name = seat?.nickname ?? player?.nickname ?? 'Người chơi đã rời bàn'
            return (
              <li key={placement.socketId} className={placement.socketId === selfSocketId ? 'is-self' : ''}>
                <span className={`uno-result-medal place-${placement.place}`}>{placement.place}</span>
                <Avatar name={name} src={mediaUrl(player?.avatarPath)} small />
                <span className="uno-result-name">
                  <strong>{name}</strong>
                  <small>{PLACE_LABEL[placement.place - 1] ?? `Hạng ${placement.place}`}</small>
                </span>
                <span className="uno-result-points">{placement.handPoints} điểm trên tay</span>
              </li>
            )
          })}
        </ol> : <p className="uno-result-note">Chưa có bảng thứ hạng.</p>}

        {self && !rematchNote && stake && <p role="status" id="uno-rematch-stake" className="uno-stake-note">Ván mới tự động đặt {stake}.</p>}
        <div className="uno-result-actions">
          {self && !rematchNote && (
            <button type="button" aria-describedby={stake ? 'uno-rematch-stake' : undefined} className={`uno-btn ${self.ready ? 'is-quiet' : 'is-primary'}`} disabled={busy} onClick={onReady}>
              {self.ready ? <Check size={17} /> : <RotateCcw size={17} />}
              {self.ready ? 'Đã sẵn sàng chơi lại · Hủy' : 'Chơi lại ván nữa'}
            </button>
          )}
          {host && !rematchNote && (
            <button type="button" aria-describedby={stake ? 'uno-rematch-stake' : undefined} className="uno-btn is-lime" disabled={busy || !allReady} onClick={onStart}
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
        {self && rematchNote && <p className="uno-result-note">{rematchNote}</p>}
        {host && !rematchNote && !allReady && <p className="uno-result-note">Chờ tất cả người chơi bấm sẵn sàng để chia ván mới.</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </div>
  )
}
