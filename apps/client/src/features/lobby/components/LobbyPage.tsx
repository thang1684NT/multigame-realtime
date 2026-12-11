import { ArrowRight, Plus, ScanLine, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { useApiQuery } from '../../../hooks/useApiQuery'
import type { Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { RoomDialogs } from '../../room/components/RoomDialogs'
import { useLobbyStore } from '../stores/lobby.store'
import { GameCard } from './GameCard'
import PublicRoomList from './PublicRoomList'
export default function LobbyPage() {
  const { rooms, room, account, connected, connectionError } = useAppStore(),
    setDialog = useLobbyStore((state) => state.setDialog)
  const friends = useApiQuery<Array<{ status: string; player: Player }>>(
    'friends',
    '/friends',
    Boolean(account && !account.isGuest)
  )
  const online =
    friends.data
      ?.filter(
        (item) =>
          item.status === 'ACCEPTED' && ['ONLINE', 'IN_GAME'].includes(item.player?.status ?? '')
      )
      .slice(0, 3) ?? []
  return (
    <section className="lobby-page">
      <header className="lobby-heading">
        <div>
          <h1>
            Chọn một ván. <em>Bật cuộc vui.</em>
          </h1>
          <p>Ba trò chơi. Những cuộc vui bất tận.</p>
        </div>
        <div className="lobby-actions">
          <button className="primary" onClick={() => setDialog({ kind: 'create', game: 'CHESS' })}>
            <Plus size={17} />
            Tạo phòng
          </button>
          <button className="secondary" onClick={() => setDialog({ kind: 'join' })}>
            <ScanLine size={17} />
            Nhập mã
          </button>
        </div>
      </header>
      {room && (
        <Link className="resume-banner" to={'/rooms/' + room.code}>
          <span className="pulse-dot" />
          Bạn đang có phòng · {room.name}
          <span>
            Quay lại ván <ArrowRight size={16} />
          </span>
        </Link>
      )}
      <div className="game-bento">
        <GameCard game="CHESS" featured />
        <GameCard game="CARO" />
        <GameCard game="PICTIONARY" />
      </div>
      <section className="join-friends-section" aria-labelledby="join-friends-title">
        <div className="section-heading">
          <h2 id="join-friends-title">Vào phòng cùng bạn</h2>
          {rooms.length > 2 && (
            <button className="text-link" onClick={() => setDialog({ kind: 'join' })}>
              Nhập mã phòng <ArrowRight size={15} />
            </button>
          )}
        </div>
        <div className="room-preview-layout">
          <div className="room-preview-list">
            <PublicRoomList
              rooms={rooms}
              connected={connected}
              connectionError={connectionError}
              onJoinRoom={(code, password) => setDialog({ kind: 'join', code, password })}
              onCreate={() => setDialog({ kind: 'create', game: 'CHESS' })}
            />
          </div>
          <Link to="/friends" className="friends-presence" aria-label="Bạn bè và lời mời">
            {online.map(({ player }) => (
              <Avatar key={player.id} name={player.displayName} src={player.avatarUrl} online />
            ))}
            {online.length === 0 && (
              <>
                <span className="presence-outline">
                  <UsersRound size={21} />
                </span>
                <span>
                  Rủ bạn
                  <br />
                  <strong>cùng chơi</strong>
                </span>
              </>
            )}
            <span className="presence-plus">
              <Plus size={17} />
            </span>
          </Link>
        </div>
      </section>
      <RoomDialogs />
    </section>
  )
}
