import type { PublicRoomSummary } from '@multigame/contracts'
import { CHESS_POOLS } from '@multigame/contracts/chess'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { ArrowRight, Eye, KeyRound, LockKeyhole, UsersRound } from 'lucide-react'
import { GAME_META } from '../../../constants/games'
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
  const parts: string[] = []
  if (room.game === 'CHESS' || room.game === 'XIANGQI') {
    const clock = room.timeSeconds === undefined ? undefined : room.timeSeconds <= 0
      ? 'Không giới hạn'
      : `${Number((room.timeSeconds / 60).toFixed(2))}+${room.increment ?? 0}`
    if (room.game === 'CHESS') {
      const presets = room.mode === 'RANKED' ? Object.values(CHESS_POOLS) : [...Object.values(CASUAL_CLOCKS), ...Object.values(CHESS_POOLS)]
      const pool = presets.find(preset => preset.seconds === room.timeSeconds && preset.increment === (room.increment ?? 0))
      if (clock) parts.push(pool ? `${pool.label} · ${clock}` : `Tùy chỉnh · ${clock}`)
    } else {
      parts.push(XIANGQI_VARIANTS[room.xiangqiVariant ?? 'OPEN'].label)
      if (clock) parts.push(clock)
    }
  }
  if (room.game === 'PICTIONARY') {
    if (room.roundSeconds) parts.push(`${room.roundSeconds}s/vòng`)
  } else if (room.turnSeconds && room.turnSeconds > 0) parts.push(`${room.turnSeconds}s/lượt`)
  return parts.join(' · ')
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
        const format = roomFormat(room)
        return (
        <button
          key={room.code}
          type="button"
          className="room-preview"
          disabled={busy || room.locked || (needsSpectator && (!room.allowSpectators || (room.spectatorCount ?? 0) >= 20))}
          aria-label={(spectate ? 'Xem trận ' : 'Tham gia phòng ') + room.name}
          onClick={() => spectate ? onJoinRoom(room.code, room.hasPassword, true) : onJoinRoom(room.code, room.hasPassword)}
        >
          <span className={'room-game-icon ' + room.game.toLowerCase()}>
            {room.game === 'CHESS' ? '♞' : room.game === 'XIANGQI' ? '帥' : room.game === 'CARO' ? '×' : '✎'}
          </span>
          <span className="room-preview-copy">
            <span className="room-preview-title">
              <strong>{room.name}</strong>
              {room.locked ? (
                <LockKeyhole size={15} aria-label="Phòng khóa" />
              ) : room.hasPassword ? (
                <KeyRound size={15} aria-label="Có mật khẩu" />
              ) : null}
            </span>
            <span className="room-preview-meta">{GAME_META[room.game].name}{format && ` · ${format}`}</span>
            <span className="room-preview-status">{room.status === 'PLAYING' ? 'Đang đấu' : 'Chờ chơi'}{(room.spectatorCount ?? 0) > 0 && ` · ${room.spectatorCount} người xem`}</span>
          </span>
          <span className="room-capacity">
            <UsersRound size={14} aria-hidden="true" />
            <span>{room.playerCount}/{room.maxPlayers}<span className="sr-only"> người chơi</span></span>
          </span>
          <span className="room-join-arrow" title={spectate ? 'Xem trận' : 'Vào phòng'}>
            {spectate ? <Eye size={17} /> : <ArrowRight size={17} />}
          </span>
        </button>
      )})}
    </>
  )
}
