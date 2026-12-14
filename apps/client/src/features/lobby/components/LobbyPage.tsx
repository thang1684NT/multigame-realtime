import { ArrowRight, Plus, ScanLine, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { useApiQuery } from '../../../hooks/useApiQuery'
import type { Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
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
  const casualRooms = rooms.filter((item) => item.mode !== 'RANKED')
  return (
    <section className="lobby-page">
      <header className="lobby-heading">
        <div>
          <h1>
            Chọn một ván. <em>Bật cuộc vui.</em>
          </h1>
          <p>Sáu trò chơi. Những cuộc vui bất tận.</p>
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
      <div className="game-showcase" aria-label="Khám phá trò chơi">
        <GameCard game="CHESS" />
        <GameCard game="XIANGQI" />
        <GameCard game="UNO" />
        <GameCard game="MEONO" />
        <GameCard game="CARO" />
        <GameCard game="PICTIONARY" />
      </div>
      <section className="join-friends-section" aria-labelledby="open-rooms-title">
        <div className="section-heading">
          <h2 id="open-rooms-title">Phòng giải trí đang mở</h2>
          <Link className="text-link" to="/rooms">
            Xem tất cả phòng <ArrowRight size={15} />
          </Link>
        </div>
        <div className="room-preview-layout">
          <div className="room-preview-list">
            <PublicRoomList
              rooms={casualRooms}
              connected={connected}
              connectionError={connectionError}
              onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })}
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
    </section>
  )
}
