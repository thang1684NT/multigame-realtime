import type { ActiveRoom } from '@multigame/contracts'
import { Check, Crown, Eye, MessageCircle, ScrollText, UsersRound, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import RoomChat from '../../features/chat/components/RoomChat'
import { Avatar } from '../../components/common/Avatar'
import { useAppStore } from '../../stores/app.store'
import { mediaUrl } from '../../utils/media'
import { UnoRankBadge } from './UnoRank'
import { UnoCardImage } from './UnoCard'
import { unoLogText, type UnoLogEntry } from './useUnoLog'
import { resolveUnoSkin } from './skin'
import { useInventory } from '../../features/cosmetics/hooks/useCosmetics'

const TABS = [
  { key: 'log', label: 'Diễn biến', Icon: ScrollText },
  { key: 'chat', label: 'Trò chuyện', Icon: MessageCircle },
  { key: 'players', label: 'Người chơi', Icon: UsersRound }
] as const
type TabKey = typeof TABS[number]['key']

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

export function UnoSidebar({ room, log, open, onUnread, onClose }: {
  room: ActiveRoom
  log: UnoLogEntry[]
  open: boolean
  onUnread: (unread: boolean) => void
  onClose: () => void
}) {
  const { socket, connected } = useAppStore()
  const [tab, setTab] = useState<TabKey>('log')
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const logRef = useRef<HTMLOListElement>(null)
  const state = room.unoState
  const chatRef = useRef<HTMLElement>(null)
  const wasOpen = useRef(open)
  const followLog = useRef(true)
  const lastChat = room.messages.filter(message => message.kind?.toUpperCase() !== 'SYSTEM' && message.senderSocketId !== 'system' && message.senderSocketId !== socket?.id).at(-1)?.id
  const [seenChat, setSeenChat] = useState(lastChat)
  const unread = Boolean(lastChat && seenChat !== lastChat)
  const inventory = useInventory('UNO')
  const skin = resolveUnoSkin(inventory.data?.equippedByGame?.UNO ?? inventory.data?.equipped)

  useEffect(() => {
    if (open && !wasOpen.current) refs.current[TABS.findIndex(item => item.key === tab)]?.focus({ preventScroll: true })
    wasOpen.current = open
    if (open && tab === 'chat') {
      const chat = chatRef.current?.querySelector('.chat-log')
      if (chat) chat.scrollTop = chat.scrollHeight
    }
  }, [open, tab])
  useEffect(() => {
    if (open && tab === 'log' && followLog.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
    if (!log.length) followLog.current = true
  }, [log, tab, open])
  useEffect(() => {
    if (open && tab === 'chat') setSeenChat(lastChat)
    onUnread(unread)
  }, [open, tab, lastChat, unread, onUnread])

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? TABS.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    setTab(TABS[next].key)
    refs.current[next]?.focus()
  }

  return (
    <aside id="uno-rail" className="uno-side" aria-label="Thông tin bàn MỘT!" hidden={!open}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}>
      <section className="uno-side-summary">
        <div className="uno-side-summary-head">
          <span className="uno-side-kicker">{room.settings?.mode === 'RANKED' ? 'Đấu xếp hạng' : 'Chơi vui'}</span>
          <span className={`uno-side-status ${state?.status === 'PLAYING' ? 'is-live' : ''}`}>
            <i aria-hidden="true" />
            {state ? (state.status === 'FINISHED' ? 'Đã kết thúc' : 'Đang chơi') : 'Chờ chia bài'}
          </span>
            <button type="button" className="uno-side-close" onClick={onClose} aria-label="Đóng bảng tin bàn chơi">
              <X size={15} aria-hidden="true" />
            </button>
        </div>
        <dl>
          <div><dt>Số người</dt><dd>{room.players.length}/{room.maxPlayers}</dd></div>
          <div><dt>Mỗi lượt</dt><dd>{state?.turnSeconds ?? room.settings?.turnSeconds ?? 30}s</dd></div>
          <div><dt>Trên bàn</dt><dd>{state ? `${state.drawPileCount} lá rút` : '—'}</dd></div>
        </dl>
      </section>

      <div className="uno-side-tabs" role="tablist" aria-label="Thông tin bàn chơi">
        {TABS.map(({ key, label, Icon }, index) => (
          <button
            key={key}
            ref={node => { refs.current[index] = node }}
            id={`uno-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`uno-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={event => move(event, index)}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
            {key === 'chat' && unread && <i className="uno-tab-dot" role="img" aria-label="Có tin nhắn mới" />}
          </button>
        ))}
      </div>

      <section
        className="uno-side-panel uno-side-log"
        role="tabpanel"
        id="uno-panel-log"
        aria-labelledby="uno-tab-log"
        hidden={tab !== 'log'}
      >
        {log.length ? (
          <ol className="uno-log" ref={logRef} tabIndex={0} aria-label="40 diễn biến gần nhất nhận được trong phiên"
            onScroll={event => {
              const list = event.currentTarget
              followLog.current = list.scrollHeight - list.scrollTop - list.clientHeight < 16
            }}>
            {log.map(entry => (
              <li key={entry.key} className={`uno-log-${entry.type}`}>
                {entry.card ? (
                  <span className="uno-log-card">
                    <UnoCardImage skin={skin} card={entry.card} decorative />
                  </span>
                ) : (
                  <span className={`uno-log-marker is-${entry.type}`} aria-hidden="true" />
                )}
                <span className="uno-log-copy">
                  <strong>{unoLogText(entry)}</strong>
                  <small>{timeFormat.format(entry.at)}</small>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="uno-side-empty">
            <ScrollText size={26} aria-hidden="true" />
            <strong>Chưa có nước bài nào</strong>
            <p>Lá đầu tiên được đánh sẽ xuất hiện ở đây.</p>
          </div>
        )}
        {log.length > 0 && <small className="uno-log-note">Tối đa 40 diễn biến nhận được trong phiên.</small>}
      </section>

      <section
        className="uno-side-panel uno-side-chat"
        ref={chatRef}
        role="tabpanel"
        id="uno-panel-chat"
        aria-labelledby="uno-tab-chat"
        hidden={tab !== 'chat'}
      >
        {!connected && <p role="status">Đang kết nối lại…</p>}
        <RoomChat socket={connected ? socket : null} room={room} currentSocketId={socket?.id ?? ''} />
      </section>

      <section
        className="uno-side-panel uno-side-people"
        role="tabpanel"
        id="uno-panel-players"
        aria-labelledby="uno-tab-players"
        hidden={tab !== 'players'}
      >
        <h3>Người chơi · {room.players.length}/{room.maxPlayers}</h3>
        <ul>
          {room.players.map(player => (
            <li key={player.socketId}>
              <Avatar name={player.nickname} src={mediaUrl(player.avatarPath)} small online={player.connected !== false} />
              <span>
                <strong>{player.nickname}{player.socketId === socket?.id ? ' · Bạn' : ''}</strong>
                <small>
                  {player.isBot ? `Bot ${player.difficulty === 'hard' ? 'khó' : player.difficulty === 'easy' ? 'dễ' : 'vừa'}` : <UnoRankBadge rating={player.rating ?? 400} compact />}
                </small>
              </span>
              {room.hostSocketId === player.socketId && <Crown size={14} aria-label="Chủ phòng" />}
              {player.ready && <Check size={15} aria-label="Sẵn sàng" />}
            </li>
          ))}
        </ul>
        <h3>Khán giả · {room.spectators?.length ?? 0}</h3>
        {room.spectators?.length ? (
          <ul>
            {room.spectators.map(person => (
              <li key={person.socketId}>
                <Eye size={15} aria-hidden="true" />
                <span><strong>{person.nickname}</strong><small>Đang xem</small></span>
              </li>
            ))}
          </ul>
        ) : <p className="uno-side-muted">Chưa có khán giả.</p>}
      </section>
    </aside>
  )
}
