import type { ActiveRoom } from '@multigame/contracts'
import { ArrowRight, KeyRound, Settings2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { PageHeading } from '../../../components/common/PageHeading'
import { ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { queryClient } from '../../../lib/query-client'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import type { RoomInvitation } from '../../friendship/types'
import { useRoomActions } from '../../room/hooks/useRoomActions'
import { NotificationFeed } from './NotificationFeed'
import '../notifications.css'

function InviteRoles() {
  return (
    <fieldset className="notification-roles">
      <legend>Vai trò khi vào phòng</legend>
      <label>
        <input type="radio" name="role" value="player" defaultChecked />
        Người chơi
      </label>
      <label>
        <input type="radio" name="role" value="spectator" />
        Khán giả
      </label>
    </fieldset>
  )
}

export default function NotificationsPage() {
  const account = useAppStore((state) => state.account),
    registered = Boolean(account && !account.isGuest),
    invites = useApiQuery<RoomInvitation[]>(
      'invites',
      '/room-invites',
      registered,
      20000
    )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const room = useRoomActions()
  const pending = invites.data?.filter((invite) => invite.status === 'PENDING') ?? []
  const selected = pending.find((invite) => invite.id === selectedId)
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['invites'] })
    ])
  }
  const accept = (event: FormEvent<HTMLFormElement>, invite: RoomInvitation) => {
    event.preventDefault()
    if (room.busy || !invite.available || invite.locked) return
    if (invite.hasPassword && !selected) {
      room.setError('')
      setSelectedId(invite.id)
      return
    }
    const data = new FormData(event.currentTarget)
    const spectator = data.get('role') === 'spectator'
    void room.run(async () => {
      const result = await room.command<ActiveRoom>('room:invite:respond', {
        inviteId: invite.id,
        action: 'ACCEPT',
        password: invite.hasPassword ? String(data.get('password')) : undefined,
        spectator
      })
      setSelectedId(null)
      await refresh()
      room.enter(result)
      toast(spectator ? 'Đã vào phòng với vai trò khán giả.' : 'Đã vào phòng. Chúc bạn chơi vui!')
    })
  }
  const decline = (inviteId: string) => room.run(async () => {
    await room.command('room:invite:respond', { inviteId, action: 'DECLINE' })
    await refresh()
    toast('Đã từ chối lời mời.')
  })
  return (
    <>
      <PageHeading
        eyebrow="ĐỪNG BỎ LỠ CUỘC VUI"
        title="Thông báo & lời mời"
        description="Lời mời từ bạn bè và những cột mốc của bạn."
        action={registered && (
          <Link className="btn secondary" to="/profile?tab=settings">
            <Settings2 size={17} aria-hidden="true" />Cài đặt thông báo
          </Link>
        )}
      />
      {room.error && !selected && <p className="field-error" role="alert">{room.error}</p>}
      {registered && (invites.isPending ? (
        <Loading label="Đang tải lời mời…" />
      ) : invites.error ? (
        <ErrorState message={invites.error.message} retry={() => void invites.refetch()} />
      ) : !pending.length ? (
        <p className="notification-no-invites muted">Không có lời mời chơi đang chờ.</p>
      ) : (
        <section className="invite-grid notification-invites" aria-label="Lời mời chơi đang chờ">
          {pending.map((invite) => (
            <article className="surface invite-card" key={invite.id} id={`invite-${invite.id}`} tabIndex={-1}>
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
              <form
                className="invite-actions"
                aria-label={`Lời mời vào ${invite.room.name} từ ${invite.sender.displayName}`}
                onSubmit={(event) => accept(event, invite)}
              >
                {invite.available && !invite.locked && !invite.hasPassword && <InviteRoles />}
                <Button type="submit" disabled={room.busy || !invite.available || invite.locked}>
                  {invite.hasPassword ? <KeyRound size={16} /> : <ArrowRight size={16} />}Vào phòng
                </Button>
                <Button type="button" variant="secondary" disabled={room.busy} onClick={() => void decline(invite.id)}>
                  Từ chối
                </Button>
              </form>
            </article>
          ))}
        </section>
      ))}
      <NotificationFeed pending={pending} />
      {account?.isGuest && (
        <p className="hint">
          <Link to="/register">Tạo tài khoản</Link> để kết bạn và nhận lời mời vào phòng.
        </p>
      )}
      <Modal
        open={Boolean(selected)}
        title="Vào phòng được mời"
        description={selected?.room.name}
        onClose={() => {
          setSelectedId(null)
          room.setError('')
        }}
      >
        {selected && <form onSubmit={(event) => accept(event, selected)}>
          {selected.hasPassword && <Field id="invite-password" label="Mật khẩu phòng">
            <Input
              id="invite-password"
              name="password"
              type="password"
              required
              autoFocus
              maxLength={64}
              autoComplete="off"
            />
          </Field>}
          <InviteRoles />
          {(!selected.available || selected.locked || room.error) && (
            <p role="alert" className="field-error">
              {!selected.available ? 'Phòng đã đóng' : selected.locked ? 'Phòng đang khóa' : room.error}
            </p>
          )}
          <Button type="submit" busy={room.busy} disabled={!selected.available || selected.locked}>
            Vào phòng
            <ArrowRight size={17} />
          </Button>
        </form>}
      </Modal>
    </>
  )
}
