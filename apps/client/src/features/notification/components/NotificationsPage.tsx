import type { ActiveRoom } from '@multigame/contracts'
import { ArrowRight, Check, KeyRound, Mail } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import type { RoomInvitation } from '../../friendship/types'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import type { Notification } from '../types'
export default function NotificationsPage() {
  const account = useAppStore((state) => state.account),
    notices = useApiQuery<Notification[]>('notifications', '/notifications', true, 20000),
    invites = useApiQuery<RoomInvitation[]>(
      'invites',
      '/room-invites',
      Boolean(account && !account.isGuest),
      20000
    )
  const [selected, setSelected] = useState<RoomInvitation | null>(null),
    action = useAction(),
    room = useRoomActions()
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['invites'] })
    ])
  }
  const accept = (invite: RoomInvitation, password?: string, spectator = false) =>
    action.run(async () => {
      const result = await room.command<ActiveRoom>('room:invite:respond', {
        inviteId: invite.id,
        action: 'ACCEPT',
        password,
        spectator
      })
      setSelected(null)
      await refresh()
      room.enter(result)
      toast('Đã vào phòng. Chúc bạn chơi vui!')
    })
  const pending = invites.data?.filter((invite) => invite.status === 'PENDING') ?? []
  return (
    <>
      <PageHeading
        eyebrow="ĐỪNG BỎ LỠ CUỘC VUI"
        title="Thông báo & lời mời"
        description="Lời mời từ bạn bè và những cột mốc của bạn."
      />
      {pending.length > 0 && (
        <section className="invite-grid">
          {pending.map((invite) => (
            <article className="surface invite-card" key={invite.id}>
              <Avatar name={invite.sender.displayName} src={invite.sender.avatarUrl} />
              <div>
                <span className="eyebrow">LỜI MỜI CHƠI</span>
                <h2>{invite.sender.displayName}</h2>
                <p>
                  {invite.room.name} · {GAME_META[invite.room.game].name}
                </p>
                <small className="muted">
                  {!invite.available
                    ? 'Phòng đã đóng'
                    : invite.locked
                      ? 'Phòng đang khóa'
                      : 'Hết hạn lúc ' +
                        new Date(invite.expiresAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                </small>
              </div>
              <div className="invite-actions">
                <Button
                  busy={action.busy}
                  disabled={!invite.available || invite.locked}
                  onClick={() => (invite.hasPassword ? setSelected(invite) : void accept(invite))}
                >
                  {invite.hasPassword ? <KeyRound size={16} /> : <ArrowRight size={16} />}Vào phòng
                </Button>
                <Button
                  variant="secondary"
                  busy={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await room.command('room:invite:respond', {
                        inviteId: invite.id,
                        action: 'DECLINE'
                      })
                      await refresh()
                    })
                  }
                >
                  Từ chối
                </Button>
              </div>
            </article>
          ))}
        </section>
      )}
      <section className="surface notification-list">
        {notices.isLoading ? (
          <Loading />
        ) : notices.error ? (
          <ErrorState message={notices.error.message} retry={() => void notices.refetch()} />
        ) : !notices.data?.length ? (
          <EmptyState
            title="Chưa có thông báo"
            description="Khi có lời mời hoặc thành tích mới, bạn sẽ thấy tại đây."
          />
        ) : (
          notices.data.map((item) => (
            <div key={item.id} className={`notice-row ${item.readAt ? 'read' : ''}`}>
              <span className="notice-icon">
                <Mail size={21} />
              </span>
              <div>
                <p>{item.text}</p>
                <small>{new Date(item.createdAt).toLocaleString('vi-VN')}</small>
                {item.payload.roomCode && (
                  <small className="notice-code">Mã phòng: {item.payload.roomCode}</small>
                )}
              </div>
              <button
                className="icon-button"
                disabled={Boolean(item.readAt) || action.busy}
                aria-label={item.readAt ? 'Đã đọc thông báo' : 'Đánh dấu đã đọc'}
                onClick={() =>
                  void action.run(async () => {
                    await platformApi('/notifications/' + item.id, {}, 'PATCH')
                    await refresh()
                  })
                }
              >
                <Check size={18} />
              </button>
            </div>
          ))
        )}
      </section>
      {account?.isGuest && (
        <p className="hint">
          <Link to="/register">Tạo tài khoản</Link> để kết bạn và nhận lời mời vào phòng.
        </p>
      )}
      <Modal
        open={Boolean(selected)}
        title="Vào phòng được mời"
        description={selected?.room.name}
        onClose={() => setSelected(null)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            if (selected) void accept(selected, String(data.get('password')), data.has('spectator'))
          }}
        >
          <Field id="invite-password" label="Mật khẩu phòng">
            <Input
              id="invite-password"
              name="password"
              type="password"
              required
              autoFocus
              maxLength={64}
              autoComplete="off"
            />
          </Field>
          <label className="check-label">
            <input type="checkbox" name="spectator" />
            Vào với vai trò khán giả
          </label>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <Button busy={action.busy}>
            Vào phòng
            <ArrowRight size={17} />
          </Button>
        </form>
      </Modal>
    </>
  )
}
