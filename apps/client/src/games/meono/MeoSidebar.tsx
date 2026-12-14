import { useEffect, useRef, useState } from 'react'
import { History, MessageCircle } from 'lucide-react'
import type { ActiveRoom } from '@multigame/contracts'
import { useAppStore } from '../../stores/app.store'
import RoomChat from '../../features/chat/components/RoomChat'
import { Modal } from '../../components/ui/Modal'

export function MeoSidebar({ room }: { room: ActiveRoom }) {
  const connected = useAppStore(s => s.connected)
  const socket = useAppStore(s => s.socket)
  const [chat, setChat] = useState(true)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  let last: string | undefined
  for (let i = room.messages.length - 1; i >= 0; i--) {
    const message = room.messages[i]
    if (message.senderSocketId !== socket?.id && message.senderSocketId !== 'system' && message.kind?.toUpperCase() !== 'SYSTEM') {
      last = message.id
      break
    }
  }
  const [seen, setSeen] = useState(last)
  const unread = last && last !== seen
  useEffect(() => {
    if (!chat || !open) return
    setSeen(last)
    const log = panel.current?.querySelector('.chat-log')
    if (log) log.scrollTop = log.scrollHeight
  }, [chat, open, last])

  return <>
    <button className="mn-open-chat" aria-label="Mở chat và diễn biến" title="Chat và diễn biến" onClick={() => setOpen(true)}><MessageCircle />{unread && <i className="pulse-dot" aria-label="Có tin nhắn mới" />}</button>
    {open && <Modal title="Thông tin bàn chơi" className="mn-chat-dialog" open onClose={() => setOpen(false)}>
    <div className="mn-side-content" ref={panel}>
    <div className="mn-side-tabs mn-tools">
      <button aria-pressed={chat} onClick={() => setChat(true)}><MessageCircle />Trò chuyện{unread && <i className="pulse-dot" aria-label="Có tin nhắn mới" />}</button>
      <button aria-pressed={!chat} onClick={() => setChat(false)}><History />Diễn biến</button>
    </div>
    <div className="mn-chat" hidden={!chat}>
      <RoomChat room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} />
    </div>
    <ol className="mn-log" aria-label="Diễn biến ván" hidden={chat} reversed>
      {room.meoState?.log.slice().reverse().map((line, i) => <li key={i}>{line}</li>)}
    </ol>
    </div>
    </Modal>}
  </>
}
