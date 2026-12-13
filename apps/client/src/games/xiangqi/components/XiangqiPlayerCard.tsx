import type { ActiveRoom, PlayerInfo } from '@multigame/contracts'
import { XIANGQI_PIECE_NAMES, type XiangqiColor } from '@multigame/contracts/xiangqi'
import { Check, Circle, Crown, Hourglass, Timer } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import type { Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { XiangqiRankBadge } from '../../../features/xiangqi/XiangqiRank'
import { mediaUrl } from '../../../utils/media'
import { xiangqiPlayerName } from '../../../features/xiangqi/XiangqiBotPicker'
import { XiangqiPiece } from '../XiangqiPiece'
import { useXiangqiSkin } from '../../../features/xiangqi-skins/context'

export const xiangqiTime = (ms: number) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor(Math.max(0, ms) / 1000) % 60).padStart(2, '0')}`

export function XiangqiPlayerCard({ room, player, color, now, arena = false }: { room: ActiveRoom; player?: PlayerInfo; color: XiangqiColor; now: number; arena?: boolean }) {
  const skin = useXiangqiSkin()
  const framed = skin.active && Boolean(skin.playerFrameImage)
  const self = useAppStore(state => state.socket?.id)
  const profile = useApiQuery<Player>('xq-player', '/players/' + player?.accountId, Boolean(player?.accountId && player.registered))
  const account = useAppStore(state => state.account)
  const mine = Boolean(player && player.socketId === self), state = room.xiangqiState
  const countdown = Boolean(state && now < state.startsAt)
  const active = Boolean(state && !state.winner && !countdown && state.turn === color)
  const elapsed = active && state ? Math.max(0, Math.min(now, state.turnDeadlineAt ?? now) - state.lastTick) : 0
  const remaining = state && state.remaining[color] >= 0 ? state.remaining[color] - elapsed : null
  const seconds = active && state?.turnDeadlineAt !== undefined ? Math.max(0, Math.ceil((state.turnDeadlineAt - now) / 1000)) : null
  const urgent = active && ((seconds !== null && seconds <= 10) || (remaining !== null && remaining <= 10000))
  const ratingRow = profile.data?.xiangqiRatings?.find(row => row.variant === (state?.variant ?? room.settings?.xiangqiVariant ?? 'OPEN'))
  const rating = player?.rating ?? ratingRow?.rating ?? player?.botElo
  const placement = player?.placementPlayed ?? ratingRow?.placementPlayed ?? (player?.isBot ? 10 : 0)
  const username = profile.data?.username ?? (mine ? account?.username : null)
  const avatar = profile.data?.avatarUrl ?? (mine ? account?.avatarUrl : undefined) ?? player?.avatarPath
  const result = state?.winner ? state.winner === 'DRAW' ? 'Hòa cờ' : state.winner === color ? 'Chiến thắng' : 'Thất bại' : null
  const name = player ? username || xiangqiPlayerName(player) : 'Chờ người chơi'
  const captures = state?.captures.filter(capture => capture.by === color) ?? []
  const ready = Boolean(player && (player.ready || player.isBot))
  const showReadyBadge = Boolean(player && (!state || state.winner))
  return <article className={`xq-player ${arena ? 'xq-player-arena' : ''} ${mine ? 'xq-player-self' : ''} ${active ? 'xq-player-active' : ''} ${urgent ? 'xq-player-urgent' : ''} ${framed ? 'xq-player-skinned' : ''} ${showReadyBadge && ready ? 'xq-player-ready' : ''}`} data-side={color} aria-label={player ? `${mine ? 'Bạn' : 'Đối thủ'} · ${name}` : 'Vị trí còn trống'}>
    {framed && <span className="xq-player-ornament" aria-hidden="true" />}
    <div className="xq-avatar" aria-hidden="true">
      {avatar ? <img className="xq-avatar-image" src={mediaUrl(avatar)} alt="" referrerPolicy="no-referrer" /> : <span>{name.slice(0, 1).toLocaleUpperCase('vi') || '弈'}</span>}
      <img className="xq-avatar-frame" src={skin.avatarFrameImage ? mediaUrl(skin.avatarFrameImage) : '/artwork/xiangqi/avatar-frame.svg'} alt="" />
      {player && <i className={player.connected === false ? 'offline' : ''} />}
    </div>
    <div className="xq-player-identity">
      <div className="xq-player-name"><strong title={name}>{name}</strong>{player?.socketId === room.hostSocketId && <Crown size={12} aria-label="Chủ phòng" />}</div>
      <span className="xq-player-account">{mine ? 'Bạn' : player ? 'Người chơi' : ''}{player && <><i /><span>{player.connected === false ? 'Mất kết nối' : color === 'r' ? 'Đỏ' : 'Đen'}</span></>}</span>
      <div className="xq-player-rank">{rating !== undefined ? <><XiangqiRankBadge rating={rating} placementPlayed={placement} />{!player?.isBot && <span>{rating} Elo</span>}</> : <span>{player?.registered ? 'Chưa xếp hạng' : player ? 'Giải trí' : 'Mời bạn hoặc thêm bot'}</span>}</div>
      {showReadyBadge && <span className={`xq-ready-badge ${ready ? 'is-ready' : 'is-waiting'}`} role="status"><span className="xq-ready-dot" aria-hidden="true">{ready ? <Check size={13} strokeWidth={3.5} /> : <Hourglass size={12} />}</span>{ready ? 'SẴN SÀNG' : 'CHƯA SẴN SÀNG'}</span>}
    </div>
    <div className="xq-player-clock">
      <strong className={urgent ? 'urgent' : ''} aria-label={player ? 'Thời gian còn lại của ' + name : undefined}>{state ? remaining === null ? '∞' : xiangqiTime(remaining) : '—:—'}</strong>
      <span role={seconds !== null ? 'timer' : undefined} aria-label={seconds !== null ? `Lượt của ${name} còn ${seconds} giây` : undefined}>{seconds !== null ? <><Timer size={12} />{seconds}s / lượt</> : result ?? (countdown ? 'Sắp khai cuộc' : active ? 'Đang suy nghĩ' : player?.ready && !state ? 'Đã sẵn sàng' : 'Chờ lượt')}</span>
    </div>
    <div className="xq-player-state" aria-live="polite">{active ? <><Hourglass size={12} /><span>{mine ? 'Lượt của bạn' : 'Đang suy nghĩ'}</span><span className="xq-thinking" aria-hidden="true"><i /><i /><i /></span></> : <><Circle size={9} /><span>{result ?? (player ? mine ? 'Kỳ thủ của bạn' : 'Đối thủ' : 'Đang chờ')}</span></>}</div>
    {active && state && seconds !== null && state.turnSeconds > 0 && <div className="xq-player-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, seconds / state.turnSeconds * 100))}%` }} /></div>}
    {arena && state && <div className="xq-capture-rail xq-card-captures">
      <small>Quân đã ăn <strong>{captures.length}</strong></small>
      <span>{captures.map((capture, index) => <span key={index} className={`xq-captured xq-${capture.color}`} role="img"
        aria-label={capture.identity ? `${XIANGQI_PIECE_NAMES[capture.identity]} ${capture.color === 'r' ? 'đỏ' : 'đen'}` : `Quân úp ${capture.color === 'r' ? 'đỏ' : 'đen'}`}
        title={capture.identity ? XIANGQI_PIECE_NAMES[capture.identity] : 'Quân úp · chỉ người ăn được xem'}>
        <XiangqiPiece color={capture.color} role={capture.identity} />
      </span>)}</span>
    </div>}
  </article>
}
