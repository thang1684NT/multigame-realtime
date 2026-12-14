import { useState } from 'react'
import { ListOrdered, MessageCircle, UsersRound } from 'lucide-react'
import type { ActiveRoom } from '@multigame/contracts'
import type { Socket } from 'socket.io-client'
import RoomChat from '../../chat/components/RoomChat'
import { EmptyState } from '../../../components/feedback/Feedback'

export function RoomSidebar({
  room,
  socket,
  currentSocketId
}: {
  room: ActiveRoom
  socket: Socket | null
  currentSocketId: string
}) {
  const [tab, setTab] = useState<'chat' | 'moves'>('chat')
  // Pictionary has no moves to list.
  const hasMoves = room.game !== 'PICTIONARY'
  const moves =
    room.caroState?.history?.map(
      (move) => `${move.mark} · Hàng ${move.row + 1}, cột ${move.col + 1}`
    ) ??
    room.chessState?.moves.map(move => move === '--' ? 'Hết giờ · Bỏ lượt' : move) ??
    room.xiangqiState?.moves.map(move => `${move.from} → ${move.to}`) ??
    []
  return (
    <div className="desktop-chat surface room-conversation">
      <header className="conversation-heading">
        <UsersRound size={14} />
        <span>{room.players.length} người trong phòng</span>
        <span className="tag">{room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'}</span>
      </header>
      {hasMoves && <div className="conversation-tabs" role="tablist" aria-label="Thông tin ván">
        <button
          id="room-chat-tab"
          role="tab"
          aria-selected={tab === 'chat'}
          aria-controls="room-chat-panel"
          onClick={() => setTab('chat')}
        >
          <MessageCircle size={13} />
          Trò chuyện
        </button>
        <button
          id="room-moves-tab"
          role="tab"
          aria-selected={tab === 'moves'}
          aria-controls="room-moves-panel"
          onClick={() => setTab('moves')}
        >
          <ListOrdered size={13} />
          Nước đi
        </button>
      </div>}
      <section
        id="room-chat-panel"
        className="sidebar-tab-panel"
        role="tabpanel"
        aria-labelledby="room-chat-tab"
        hidden={tab !== 'chat'}
      >
        <RoomChat socket={socket} room={room} currentSocketId={currentSocketId} />
      </section>
      <section
        id="room-moves-panel"
        className="sidebar-tab-panel moves-tab-panel"
        role="tabpanel"
        aria-labelledby="room-moves-tab"
        hidden={tab !== 'moves'}
      >
        {moves.length ? (
          <ol className="live-move-list" aria-label="Các nước đã đi">
            {moves.map((move, index) => (
              <li key={index}>
                <span>{index + 1}.</span>
                <strong>{move}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState title="Chưa có nước đi" description="Mỗi nước hợp lệ sẽ xuất hiện ở đây." />
        )}
      </section>
    </div>
  )
}
