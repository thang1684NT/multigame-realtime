import type { PublicRoomSummary } from '@multigame/contracts'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { ArrowRight, Coins, Crown, Eye, Gauge, KeyRound, LockKeyhole, UserRound, UsersRound } from 'lucide-react'
import { formatCompactCoins } from '../../xu/hooks'
import { mediaUrl } from '../../../utils/media'
type Props = {
  rooms: PublicRoomSummary[]
  connected: boolean
  connectionError?: string
  busy?: boolean
  limit?: number
  emptyMessage?: string
  onJoinRoom: (code: string, password?: boolean, spectator?: boolean) => void
  onCreate?: () => void
}

function roomFormat(room: PublicRoomSummary) {
  // Show the mode NAME for preset clocks; only custom clocks spell out the time format.
  if (room.game === 'PICTIONARY') return room.roundSeconds ? `${room.roundSeconds}s/vòng` : ''
  if (room.game !== 'CHESS' && room.game !== 'XIANGQI') return ''
  const clock = room.timeSeconds === undefined ? undefined : room.timeSeconds <= 0
    ? 'Không giới hạn'
    : `${Number((room.timeSeconds / 60).toFixed(2))}+${room.increment ?? 0}`
  const presets = room.game === 'CHESS'
    ? (room.mode === 'RANKED' ? Object.values(CHESS_POOLS) : [...Object.values(CASUAL_CLOCKS), ...Object.values(CHESS_POOLS)])
    : Object.values(CASUAL_CLOCKS)
  const preset = presets.find(item => item.seconds === room.timeSeconds && item.increment === (room.increment ?? 0))
  const turn = !preset && room.turnSeconds && room.turnSeconds > 0 ? ` · ${room.turnSeconds}s/lượt` : ''
  if (room.game === 'XIANGQI') {
    const variant = XIANGQI_VARIANTS[room.xiangqiVariant ?? 'OPEN'].label
    return preset ? `${variant} · ${preset.label}` : `${variant} · Tùy chỉnh${clock ? ` · ${clock}` : ''}${turn}`
  }
  return preset ? preset.label : `Tùy chỉnh${clock ? ` · ${clock}` : ''}${turn}`
}

export default function PublicRoomList({
  rooms,
  connected,
  connectionError,
  busy,
  limit = 4,
  emptyMessage = 'Chưa có phòng đang mở.',
  onJoinRoom,
  onCreate
}: Props) {
  if (!connected)
    return (
      <div className="empty-rooms" role={connectionError ? 'alert' : 'status'}>
        <UsersRound size={20} />
        <span>{connectionError || 'Đang kết nối máy chủ…'}</span>
      </div>
    )
  if (!rooms.length)
    return (
      <div className="empty-rooms">
        <UsersRound size={20} />
        <span>{emptyMessage}</span>
        {onCreate && (
          <button className="text-link" onClick={onCreate}>
            Tạo phòng đầu tiên →
          </button>
        )}
      </div>
    )
  return (
    <>
      {rooms.slice(0, limit).map((room) => {
        const needsSpectator = room.status === 'PLAYING' || room.playerCount >= room.maxPlayers
        const spectate = needsSpectator && Boolean(room.allowSpectators)
        const aiLabel = room.botVsBot ? 'AI đấu AI' : room.virtualRoom ? 'Đấu AI' : ''
        const stakeLabel = room.botVsBot ? '' : room.virtualRoom && room.botPractice ? 'Miễn phí'
          : room.xuStake ? `Cược ${room.virtualRoom ? room.xuStake.toLocaleString('vi-VN') : formatCompactCoins(room.xuStake)} Xu` : ''
        const format = roomFormat(room)
        const glyph = room.game === 'CHESS' ? '♞' : room.game === 'XIANGQI' ? '帥' : room.game === 'CARO' ? '×' : room.game === 'UNO' ? 'M' : room.game === 'MEONO' ? '🐾' : '✎'
        const versus = room.playerCount >= 2
        return (
        <button
          key={room.code}
          type="button"
          className={`room-preview${room.game === 'UNO' ? ' room-preview-uno' : ''}${room.status === 'PLAYING' ? ' room-card-live' : ''}`}
          disabled={busy || room.locked || (needsSpectator && (!room.allowSpectators || (room.spectatorCount ?? 0) >= 20))}
          aria-label={[(spectate ? 'Xem trận ' : 'Tham gia phòng ') + room.name, aiLabel, room.virtualRoom && stakeLabel].filter(Boolean).join(' · ')}
          onClick={() => spectate ? onJoinRoom(room.code, room.hasPassword, true) : onJoinRoom(room.code, room.hasPassword)}
        >
          <span className="room-card-top">
            <span className="room-medallion-wrap">
              <span className={'room-medallion ' + room.game.toLowerCase()} aria-hidden="true">{glyph}</span>
              <span className={`room-live-dot ${room.status === 'PLAYING' ? 'is-playing' : 'is-waiting'}`} title={room.status === 'PLAYING' ? 'Đang chơi' : 'Đang chờ'} aria-hidden="true" />
              <span className="sr-only">{room.status === 'PLAYING' ? 'Đang chơi' : 'Đang chờ'}{(room.spectatorCount ?? 0) > 0 && ` · ${room.spectatorCount} người xem`}</span>
            </span>
            <span className="room-capacity">
              <UsersRound size={12} aria-hidden="true" />
              <span>{room.playerCount}/{room.maxPlayers}<span className="sr-only"> người chơi</span></span>
            </span>
          </span>
          <span className="room-versus" aria-hidden="true">
            {room.game === 'UNO' || room.game === 'MEONO' ? (
              /* UNO tables seat up to 6: show every seat (filled avatars,
                 then dashed empties) instead of the two-player VS layout. */
              <span className="room-player-stack">
                {Array.from({ length: room.maxPlayers }, (_, index) => {
                  const preview = room.playerPreviews?.[index]
                  const filled = preview !== undefined || index < room.playerCount
                  const avatarPath = preview?.avatarPath ?? (index === 0 ? room.hostAvatarPath : index === 1 ? room.opponentAvatarPath : undefined)
                  const nickname = preview?.nickname ?? (index === 0 ? room.hostNickname : index === 1 ? room.opponentNickname : undefined)
                  const isHost = preview?.isHost ?? index === 0
                  return (
                    <span key={index} className={`room-slot${filled ? ' is-filled' : ' is-empty'}${isHost ? ' is-host' : ''}`} title={filled ? nickname : undefined}>
                      {filled
                        ? avatarPath
                          ? <img className="room-player-avatar-img" src={mediaUrl(avatarPath)} alt="" referrerPolicy="no-referrer" />
                          : (nickname ?? '?').charAt(0).toUpperCase()
                        : <UserRound size={13} aria-hidden="true" />}
                    </span>
                  )
                })}
              </span>
            ) : (
              <span className="room-player-row">
                <span className="room-player-logo-wrap">
                  <span className="room-player-logo">{room.hostAvatarPath ? <img className="room-player-avatar-img" src={mediaUrl(room.hostAvatarPath)} alt="" referrerPolicy="no-referrer" /> : room.hostNickname.charAt(0).toUpperCase()}</span>
                  <span className="room-host-crown" title="Chủ phòng"><Crown size={11} /></span>
                </span>
                <span className="room-vs-badge">VS</span>
                {versus
                  ? <span className="room-player-logo is-opponent">{room.opponentAvatarPath ? <img className="room-player-avatar-img" src={mediaUrl(room.opponentAvatarPath)} alt="" referrerPolicy="no-referrer" /> : (room.opponentNickname ?? '?').charAt(0).toUpperCase()}</span>
                  : <span className="room-player-logo is-empty"><UserRound size={16} aria-hidden="true" /></span>}
              </span>
            )}
          </span>
          <span className="room-preview-copy">
            <span className="room-preview-title">
              {aiLabel && <span className="room-elo-chip">{aiLabel}</span>}
              <strong>{room.name}</strong>
              {room.locked ? (
                <LockKeyhole size={13} aria-label="Phòng khóa" />
              ) : room.hasPassword ? (
                <KeyRound size={13} className="room-lock-icon" aria-label="Có mật khẩu" />
              ) : null}
            </span>
            <span className="room-preview-meta">{format}</span>
            <span className="room-card-foot">
              {stakeLabel ? <span className="room-elo-chip room-xu-chip"><Coins size={11} aria-hidden="true" />{stakeLabel}</span> : room.hostElo !== undefined && <span className="room-elo-chip"><Gauge size={11} aria-hidden="true" />Elo {room.hostElo}</span>}
              {(room.spectatorCount ?? 0) > 0 && <span className="room-spectators" title={`${room.spectatorCount} người xem`}><Eye size={12} aria-hidden="true" />{room.spectatorCount}</span>}
              <span className="room-join-arrow" title={spectate ? 'Xem trận' : 'Vào phòng'}>
                {spectate ? <Eye size={14} /> : <ArrowRight size={14} />}
              </span>
            </span>
          </span>
        </button>
      )})}
    </>
  )
}
