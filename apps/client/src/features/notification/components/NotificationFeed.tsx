import { Check, CheckCheck, Gamepad2, Mail, MailOpen, Trophy, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import type { RoomInvitation } from '../../friendship/types'
import type { Notification } from '../types'

function noticeDetails(item: Notification, pending: RoomInvitation[]) {
  const { kind, friendshipId, inviteId } = item.payload
  if (kind === 'ACHIEVEMENT')
    return { icon: Trophy, link: <Link to="/profile?tab=achievements">Xem thành tích</Link> }
  if (kind === 'FRIEND_ACCEPTED')
    return { icon: Users, link: <Link to="/friends">Xem bạn bè</Link> }
  if (friendshipId)
    return { icon: Users, link: <Link to="/friends?tab=requests">Xem lời mời kết bạn</Link> }
  if (kind === 'ROOM_INVITE')
    return {
      icon: Gamepad2,
      link: pending.some((invite) => invite.id === inviteId)
        ? <a href={`#invite-${inviteId}`}>Xem lời mời</a>
        : <Link to="/rooms">Tìm phòng chơi</Link>
    }
  return { icon: item.readAt ? MailOpen : Mail, link: null }
}

export function NotificationFeed({ pending }: { pending: RoomInvitation[] }) {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const action = useAction()
  const latest = useApiQuery<Notification[]>('notifications', '/notifications', true, 20000)
  // A full page can hide older unread items. Otherwise the header's shared feed is complete.
  const fullPage = latest.data?.length === 50
  const unread = useApiQuery<Notification[]>('notifications', '/notifications?unread=true', fullPage, 20000)
  const unreadItems = fullPage ? unread.data : latest.data?.filter((item) => !item.readAt)
  const list = unreadOnly ? unreadItems : latest.data
  const query = unreadOnly && fullPage ? unread : latest

  const markRead = (id?: string) => action.run(async () => {
    await platformApi(`/notifications/${id ?? 'read-all'}`, {}, 'PATCH')
    await queryClient.invalidateQueries({ queryKey: ['notifications'] })
    toast(id ? 'Đã đánh dấu thông báo là đã đọc.' : 'Đã đánh dấu tất cả thông báo là đã đọc.')
  })

  return (
    <section className="surface notification-list" aria-label="Danh sách thông báo">
      <div className="notification-toolbar">
        <div className="segmented-tabs" role="group" aria-label="Lọc thông báo">
          <button
            type="button"
            className={!unreadOnly ? 'active' : ''}
            aria-pressed={!unreadOnly}
            onClick={() => setUnreadOnly(false)}
          >
            Tất cả
          </button>
          <button
            type="button"
            className={unreadOnly ? 'active' : ''}
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly(true)}
          >
            Chưa đọc
            {unreadItems && <span>{unreadItems.length}{unreadItems.length === 50 && '+'}</span>}
          </button>
        </div>
        <Button
          variant="secondary"
          disabled={!unreadItems?.length || action.busy}
          onClick={() => void markRead()}
        >
          <CheckCheck size={17} aria-hidden="true" />Đánh dấu tất cả đã đọc
        </Button>
      </div>
      {action.error && <p role="alert" className="field-error">{action.error}</p>}
      {query.isPending ? (
        <Loading label="Đang tải thông báo…" />
      ) : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : !list?.length ? (
        <EmptyState
          title={unreadOnly ? 'Không còn thông báo chưa đọc' : 'Chưa có thông báo'}
          description={unreadOnly ? 'Chọn Tất cả để xem lại thông báo.' : 'Khi có lời mời hoặc thành tích mới, bạn sẽ thấy tại đây.'}
        />
      ) : (
        list.map((item) => {
          const { icon: Icon, link } = noticeDetails(item, pending)
          return (
            <article key={item.id} className={`notice-row ${item.readAt ? 'read' : ''}`}>
              <span className="notice-icon" aria-hidden="true"><Icon size={21} /></span>
              <div>
                <p id={`notice-${item.id}`}>{item.text}</p>
                <small><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('vi-VN')}</time></small>
                {item.payload.roomCode && <small className="notice-code">Mã phòng: {item.payload.roomCode}</small>}
                {link && <div className="notification-destination">{link}</div>}
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={Boolean(item.readAt) || action.busy}
                aria-label={item.readAt ? 'Đã đọc thông báo' : 'Đánh dấu đã đọc'}
                aria-describedby={`notice-${item.id}`}
                title={item.readAt ? 'Đã đọc' : 'Đánh dấu đã đọc'}
                onClick={() => void markRead(item.id)}
              >
                {item.readAt ? <CheckCheck size={18} /> : <Check size={18} />}
              </button>
            </article>
          )
        })
      )}
    </section>
  )
}
