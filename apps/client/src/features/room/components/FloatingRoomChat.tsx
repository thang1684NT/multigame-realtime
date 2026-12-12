import type { ActiveRoom, ChatMessage } from '@multigame/contracts'
import { MessageCircle, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Socket } from 'socket.io-client'
import RoomChat from '../../chat/components/RoomChat'

export function FloatingRoomChat({ room, socket, currentSocketId, actions }: {
  room: ActiveRoom
  socket: Socket | null
  currentSocketId: string
  actions?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [preview, setPreview] = useState<ChatMessage | null>(null)
  const seen = useRef(new Set(room.messages.map(message => message.id)))
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    const incoming = room.messages.filter(message => !seen.current.has(message.id) &&
      message.senderSocketId !== currentSocketId && message.kind?.toUpperCase() !== 'SYSTEM' &&
      message.senderSocketId.toLowerCase() !== 'system')
    seen.current = new Set(room.messages.map(message => message.id))
    if (!open && incoming.length) {
      setPreview(incoming.at(-1)!)
      setUnread(count => count + incoming.length)
    }
    if (preview && !room.messages.some(message => message.id === preview.id)) setPreview(null)
  }, [room.messages, currentSocketId, open, preview])

  useEffect(() => {
    if (!preview) return
    const timer = window.setTimeout(() => setPreview(null), 4000)
    return () => window.clearTimeout(timer)
  }, [preview])

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [open])

  const changeOpen = (next: boolean) => {
    setOpen(next)
    setPreview(null)
    setUnread(0)
    if (!next) toggle.current?.focus()
  }

  return <div className="fullscreen-chat-dock">
    {!open && preview && <button type="button" className="fullscreen-chat-preview" onClick={() => changeOpen(true)}>
      <span role="status"><strong>{preview.nickname}</strong><span>{preview.text}</span></span>
      <span className="sr-only">Mở chat phòng</span>
    </button>}
    {open && <div ref={panel} id={panelId} className="fullscreen-chat-panel" role="region" aria-label="Chat phòng toàn màn hình"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          changeOpen(false)
        }
      }}>
      <header><strong>Trò chuyện</strong><button type="button" className="icon-button" aria-label="Thu gọn chat" onClick={() => changeOpen(false)}><X size={18} /></button></header>
      <RoomChat room={room} socket={socket} currentSocketId={currentSocketId} />
    </div>}
    <div className="fullscreen-chat-actions">
    {actions}
    <button ref={toggle} type="button" className="fullscreen-chat-toggle" aria-label={open ? 'Thu gọn chat phòng' : 'Mở chat phòng'}
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => changeOpen(!open)}>
      <MessageCircle size={22} />
      {unread > 0 && <span className="fullscreen-chat-unread" aria-label={`${unread} tin nhắn chưa đọc`}>{unread > 99 ? '99+' : unread}</span>}
    </button>
    </div>
  </div>
}
