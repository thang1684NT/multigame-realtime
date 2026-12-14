import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import type { Socket } from 'socket.io-client'
import { useDialog } from '../../../components/ui/DialogProvider'
import { lobbyClient, type ActiveRoom, type ChatMessage } from '../../../lib/socket'
import { platformApi } from '../../../services/api'

type RoomChatProps = {
  socket: Socket | null
  room: ActiveRoom
  currentSocketId: string
  title?: string
  placeholder?: string
  /** Lets a game put its own input where the message box is, with the message box available to it. */
  composer?: (messageForm: ReactNode) => ReactNode
}

const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit'
})

export default function RoomChat({ socket, room, currentSocketId, title = 'Trò chuyện trong phòng', placeholder = 'Nhập tin nhắn cho phòng (tối đa 300 ký tự)…', composer }: RoomChatProps) {
  const dialog = useDialog()
  const inputId = useId()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<ChatMessage[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [hasOlder, setHasOlder] = useState(true)
  const [reactions, setReactions] = useState<
    Record<string, { reactions: Record<string, number>; selfReactions: string[] }>
  >({})
  const [hiddenIds, setHiddenIds] = useState<string[]>([])
  const [muted, setMuted] = useState<string[]>([])
  const messages = [
    ...new Map([...history, ...room.messages].map((message) => [message.id, message])).values()
  ]
    .filter((message) => !hiddenIds.includes(message.id) && !muted.includes(message.senderSocketId))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.id.localeCompare(b.id))
  const pending = useRef<{ text: string; id: string } | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!socket) return
    const react = (data: {
      id: string
      reactions: Record<string, number>
      selfReactions: string[]
    }) => setReactions((current) => ({ ...current, [data.id]: data }))
    const hide = (data: { id: string }) => setHiddenIds((current) => [...current, data.id])
    socket.on('chat:reaction', react)
    socket.on('chat:hidden', hide)
    return () => {
      socket.off('chat:reaction', react)
      socket.off('chat:hidden', hide)
    }
  }, [socket])

  useEffect(() => {
    const container = logRef.current
    if (container) {
      container.scrollTop = container.scrollHeight
    }
  }, [room.messages.length])

  async function loadHistory() {
    if (!socket || loadingHistory) return
    setLoadingHistory(true)
    setError('')
    try {
      const older = await lobbyClient.chatHistory(socket, room.code, messages[0]?.id)
      setHistory((current) => [...older, ...current])
      setHasOlder(older.length === 50)
    } catch {
      setError('Không tải được lịch sử chat. Vui lòng thử lại.')
    } finally {
      setLoadingHistory(false)
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const trimmed = text.trim()
    if (!trimmed) {
      setError('Tin nhắn không được để trống.')
      inputRef.current?.focus()
      return
    }
    if (trimmed.length > 300) {
      setError('Tin nhắn tối đa 300 ký tự.')
      inputRef.current?.focus()
      return
    }
    if (!socket) {
      setError('Mất kết nối tới máy chủ.')
      return
    }

    setSending(true)
    try {
      if (pending.current?.text !== trimmed)
        pending.current = { text: trimmed, id: crypto.randomUUID() }
      await lobbyClient.sendMessage(socket, {
        clientMessageId: pending.current.id,
        code: room.code,
        text: trimmed
      })
      pending.current = null
      setText('')
      inputRef.current?.focus()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể gửi tin nhắn.')
    } finally {
      setSending(false)
    }
  }

  const messageForm = (
      <form className="chat-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor={inputId} className="sr-only">
          Nội dung tin nhắn
        </label>
        <div className="inline-form">
          <input
            id={inputId}
            ref={inputRef}
            value={text}
            placeholder={placeholder}
            maxLength={300}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setText(event.target.value)
              setError('')
            }}
          />
          <button type="submit" className="primary" disabled={sending || !socket}>
            Gửi
          </button>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </form>
  )

  return (
    <div className="chat-panel">
      <div className="list-heading">
        <h2>{title}</h2>
        <span className="count">{messages.length} tin nhắn</span>
      </div>

      {hasOlder && (
        <button
          type="button"
          className="secondary"
          disabled={!socket || loadingHistory}
          onClick={() => void loadHistory()}
        >
          {loadingHistory ? 'Đang tải…' : 'Tải tin nhắn cũ'}
        </button>
      )}

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="chat-log" ref={logRef} role="log" aria-live="polite">
        {muted.length > 0 && (
          <button className="secondary" type="button" onClick={() => setMuted([])}>
            Hiện lại người đã ẩn ({muted.length})
          </button>
        )}
        {messages.length === 0 ? (
          <p className="chat-empty">
            Chưa có tin nhắn nào. Hãy gửi lời chào để bắt đầu phối hợp cùng cả nhóm!
          </p>
        ) : (
          messages.map((message) => {
            const isOwn = message.senderSocketId === currentSocketId
            return (
              <div key={message.id} className={isOwn ? 'chat-item own' : 'chat-item'}>
                <div className="chat-meta">
                  <strong>{message.nickname}</strong>
                  {isOwn && <span className="chat-self">(Bạn)</span>}
                  <time dateTime={message.sentAt}>
                    {timeFormatter.format(new Date(message.sentAt))}
                  </time>
                </div>
                <p className="chat-bubble">{message.text}</p>
                <div className="chat-reactions">
                  {['👍', '❤️', '😂', '🎉', '😮'].map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="secondary"
                      aria-label={`${emoji} tin của ${message.nickname}`}
                      aria-pressed={(
                        reactions[message.id]?.selfReactions ??
                        message.selfReactions ??
                        []
                      ).includes(emoji)}
                      disabled={!socket}
                      onClick={() => {
                        if (socket)
                          void lobbyClient
                            .command(socket, 'chat:react', {
                              code: room.code,
                              messageId: message.id,
                              emoji
                            })
                            .catch((failure) => setError(String(failure)))
                      }}
                    >
                      {emoji}{' '}
                      {(reactions[message.id]?.reactions ?? message.reactions)?.[emoji] || ''}
                    </button>
                  ))}
                  {!isOwn && message.senderSocketId !== 'system' && (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setMuted((current) => [...current, message.senderSocketId])}
                      >
                        Ẩn người này
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={async () => {
                          const reason = await dialog.prompt('Lý do báo cáo tin nhắn:')
                          if (reason)
                            void platformApi('/reports', {
                              roomCode: room.code,
                              messageId: message.id,
                              reason
                            })
                              .then(() => setNotice('Đã gửi báo cáo.'))
                              .catch((failure) => setError(String(failure)))
                        }}
                      >
                        Báo cáo tin
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="chat-composer">{composer ? composer(messageForm) : messageForm}</div>
    </div>
  )
}
