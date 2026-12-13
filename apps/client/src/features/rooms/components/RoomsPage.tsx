import type { GameKey } from '@multigame/contracts'
import { Plus, ScanLine, Search } from 'lucide-react'
import { useState } from 'react'
import { PageHeading } from '../../../components/common/PageHeading'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useAppStore } from '../../../stores/app.store'
import PublicRoomList from '../../lobby/components/PublicRoomList'
import { useLobbyStore } from '../../lobby/stores/lobby.store'

type Filter = 'ALL' | GameKey

export default function RoomsPage() {
  const [game, setGame] = useState<Filter>('ALL'),
    [query, setQuery] = useState(''),
    rooms = useAppStore((state) => state.rooms),
    connected = useAppStore((state) => state.connected),
    connectionError = useAppStore((state) => state.connectionError),
    setDialog = useLobbyStore((state) => state.setDialog)

  const search = query.trim().toLocaleLowerCase('vi'),
    filtered = rooms.filter(
      (room) =>
        room.mode !== 'RANKED' &&
        (game === 'ALL' || room.game === game) &&
        (!search ||
          room.name.toLocaleLowerCase('vi').includes(search) ||
          room.code.toLocaleLowerCase('vi').includes(search))
    )

  return (
    <>
      <PageHeading
        eyebrow="PHÒNG GIẢI TRÍ"
        title="Phòng đang mở"
        description="Chọn một phòng còn chỗ hoặc tạo phòng riêng cho hội bạn."
        action={
          <>
            <Button
              variant="secondary"
              onClick={() => setDialog({ kind: 'join' })}
              aria-label="Nhập mã phòng"
            >
              <ScanLine size={17} />
              Nhập mã
            </Button>
            <Button onClick={() => setDialog({ kind: 'create', game: 'CHESS' })}>
              <Plus size={17} />
              Tạo phòng
            </Button>
          </>
        }
      />
      <section className="surface rooms-page-panel" aria-labelledby="rooms-page-title">
        <h2 id="rooms-page-title" className="sr-only">
          Danh sách phòng đang mở
        </h2>
        <div className="rooms-filter-row">
          <div className="segmented-tabs rooms-game-tabs" aria-label="Lọc theo trò chơi">
            <button
              type="button"
              className={game === 'ALL' ? 'active' : ''}
              aria-pressed={game === 'ALL'}
              onClick={() => setGame('ALL')}
            >
              Tất cả
            </button>
            {Object.entries(GAME_META).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                className={game === key ? 'active' : ''}
                aria-pressed={game === key}
                onClick={() => setGame(key as GameKey)}
              >
                {meta.name}
              </button>
            ))}
          </div>
          <div className="rooms-search">
            <Search size={17} />
            <label className="sr-only" htmlFor="rooms-search">
              Tìm phòng theo tên hoặc mã
            </label>
            <Input
              id="rooms-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm theo tên hoặc mã phòng…"
            />
          </div>
        </div>
        <p className="muted rooms-count">
          {connected
            ? `${filtered.length} phòng phù hợp · chỉ hiển thị phòng giải trí còn chờ`
            : 'Đang kết nối máy chủ…'}
        </p>
        <p className="rooms-legend" aria-label="Chú thích trạng thái phòng">
          <span><i className="room-live-dot is-playing room-legend-dot" aria-hidden="true" />Đang chơi</span>
          <span><i className="room-live-dot is-waiting room-legend-dot" aria-hidden="true" />Đang chờ</span>
        </p>
        <div className="room-preview-list rooms-page-list">
          <PublicRoomList
            rooms={filtered}
            connected={connected}
            connectionError={connectionError}
            limit={filtered.length}
            emptyMessage={
              search || game !== 'ALL'
                ? 'Không có phòng phù hợp với bộ lọc.'
                : 'Chưa có phòng đang mở.'
            }
            onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })}
            onCreate={() => setDialog({ kind: 'create', game: 'CHESS' })}
          />
        </div>
      </section>
    </>
  )
}
