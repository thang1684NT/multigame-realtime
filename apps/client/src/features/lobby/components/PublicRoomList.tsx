import type { PublicRoomSummary } from '@multigame/contracts'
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
          <strong>{room.name}</strong>
          {room.locked ? (
            <LockKeyhole size={15} aria-label="Phòng khóa" />
          ) : room.hasPassword ? (
            <KeyRound size={15} aria-label="Có mật khẩu" />
          ) : null}
          <span className="room-capacity">
            {spectate ? 'Xem trận' : `${room.playerCount}/${room.maxPlayers}`}
          </span>
          <span className="room-join-arrow">
            {spectate ? <Eye size={17} /> : <ArrowRight size={17} />}
          </span>
          <span className="sr-only">{GAME_META[room.game].name}</span>
        </button>
      )})}
    </>
  )
}
