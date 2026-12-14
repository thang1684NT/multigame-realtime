import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { MoreHorizontal } from 'lucide-react'
import type { AdminUser } from '@multigame/contracts/admin'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { roleLabel } from '../labels'

export type UserActionMode = 'profile' | 'role' | 'ban' | 'revoke' | 'password'
type Actor = { id: string; role?: string | null } | null | undefined

export const isBanned = (user: Pick<AdminUser, 'bannedUntil'>) =>
  Boolean(user.bannedUntil && new Date(user.bannedUntil) > new Date())

/** Mirrors the server rules in AdminManagementService.mutate so menus never offer a forbidden action. */
export function availableActions(user: AdminUser, actor: Actor): UserActionMode[] {
  if (!actor || user.managedByEnv || user.id === actor.id) return []
  const admin = actor.role === 'ADMIN',
    modes: UserActionMode[] = []
  if (admin && user.role !== 'ADMIN') modes.push('profile')
  if (admin && !user.isGuest) modes.push('role')
  if (admin) modes.push('revoke')
  if (user.role === 'PLAYER' && !user.isGuest) modes.push('ban')
  if (admin && !user.isGuest && user.role !== 'ADMIN') modes.push('password')
  return modes
}

export const actionLabel = (mode: UserActionMode, user: AdminUser) =>
  ({
    profile: 'Sửa hồ sơ',
    role: 'Đổi vai trò',
    ban: isBanned(user) ? 'Mở khóa' : 'Khóa tài khoản',
    revoke: 'Thu hồi phiên',
    password: 'Đặt lại mật khẩu'
  })[mode]

/** Confirmation dialog shared by the users table and the user detail page. Every action needs a reason. */
export function UserActionDialog({
  user,
  mode,
  onClose,
  suggestedDays
}: {
  user: AdminUser
  mode: UserActionMode | null
  onClose: () => void
  /** Escalation hint from the ban history (doubles the previous ban). */
  suggestedDays?: number
}) {
  const durations = [...new Set([1, 7, 30, 365, ...(suggestedDays ? [suggestedDays] : [])])].sort((a, b) => a - b)
  const action = useAction(),
    banned = isBanned(user),
    [generated, setGenerated] = useState<string | null>(null)
  const close = () => {
    if (action.busy) return
    setGenerated(null)
    onClose()
  }
  return (
    <Modal
      open={Boolean(mode)}
      onClose={close}
      title={
        {
          profile: 'Chỉnh sửa hồ sơ',
          role: 'Đổi vai trò',
          ban: banned ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
          revoke: 'Thu hồi tất cả phiên đăng nhập',
          password: 'Đặt lại mật khẩu'
        }[mode ?? 'profile']
      }
      description={'Đối tượng: ' + user.displayName + (user.username ? ' (@' + user.username + ')' : '')}
    >
      {generated ? (
        <div className="admin-form">
          <p className="admin-info">
            Mật khẩu mới chỉ hiển thị một lần. Hãy gửi cho người dùng qua kênh riêng; họ nên đổi lại sau khi đăng
            nhập.
          </p>
          <label>
            Mật khẩu mới
            <input readOnly value={generated} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div className="admin-editor-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(generated)
                  .then(() => toast('Đã sao chép mật khẩu.'))
                  .catch(() => toast('Không sao chép được, hãy chọn và sao chép thủ công.', 'error'))
              }
            >
              Sao chép
            </Button>
            <Button type="button" onClick={close}>
              Đã lưu, đóng
            </Button>
          </div>
        </div>
      ) : (
      <form
        key={mode}
        className="admin-form"
        onSubmit={(e) => {
          e.preventDefault()
          const data = Object.fromEntries(new FormData(e.currentTarget))
          const body: Record<string, unknown> = { ...data }
          if (mode === 'ban') body.days = Number(data.days)
          if (mode === 'profile') body.email = data.email || null
          if (mode === 'password' && !data.password) delete body.password
          void action.run(async () => {
            const result = await platformApi<{ generatedPassword?: string }>(
              '/admin/users/' + user.id + '/' + mode,
              body,
              mode === 'profile' || mode === 'role' ? 'PATCH' : 'POST'
            )
            await queryClient.invalidateQueries({
              predicate: (q) => String(q.queryKey[0]).startsWith('admin')
            })
            if (result?.generatedPassword) {
              setGenerated(result.generatedPassword)
              return
            }
            onClose()
            toast(mode === 'password' ? 'Đã đặt lại mật khẩu.' : 'Đã cập nhật người dùng.')
          })
        }}
      >
        {mode === 'profile' && (
          <>
            <label>
              Tên hiển thị
              <input name="displayName" defaultValue={user.displayName} minLength={2} maxLength={24} required />
            </label>
            <label>
              Email
              <input name="email" type="email" defaultValue={user.email ?? ''} />
            </label>
          </>
        )}
        {mode === 'role' && (
          <>
            <label>
              Vai trò mới
              <select name="role" defaultValue={user.role}>
                {['PLAYER', 'MODERATOR', 'ADMIN'].map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
            </label>
            <p className="admin-info">Thay đổi quyền sẽ thu hồi các phiên hiện tại. Người dùng cần đăng nhập lại.</p>
          </>
        )}
        {mode === 'ban' && (
          <>
            <label>
              Thời hạn
              <select name="days" defaultValue={banned ? '0' : String(suggestedDays ?? 7)}>
                {(banned
                  ? [[0, 'Mở khóa ngay']]
                  : durations.map((d) => [d, d + ' ngày' + (d === suggestedDays ? ' (gợi ý theo lịch sử)' : '')])
                ).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <p className="admin-info">Khóa tài khoản sẽ thu hồi phiên và ngắt kết nối đang hoạt động.</p>
          </>
        )}
        {mode === 'revoke' && <p className="admin-info">Tất cả thiết bị của người dùng sẽ phải đăng nhập lại.</p>}
        {mode === 'password' && (
          <>
            <label>
              Mật khẩu mới (để trống để tạo ngẫu nhiên)
              <input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} />
            </label>
            <p className="admin-info">Mọi phiên đăng nhập của người dùng sẽ bị thu hồi. Mật khẩu không được ghi vào nhật ký.</p>
          </>
        )}
        <label>
          Lý do
          <textarea name="reason" minLength={3} maxLength={300} rows={3} required />
        </label>
        {action.error && (
          <p role="alert" className="field-error">
            {action.error}
          </p>
        )}
        <div className="admin-editor-actions">
          <Button type="button" variant="secondary" disabled={action.busy} onClick={close}>
            Hủy
          </Button>
          <Button busy={action.busy}>Xác nhận</Button>
        </div>
      </form>
      )}
    </Modal>
  )
}

/** Keyboard-accessible row menu: Enter/Space opens, arrows move, Escape closes and returns focus. */
export function UserRowMenu({
  user,
  actor,
  onPick
}: {
  user: AdminUser
  actor: Actor
  onPick: (mode: UserActionMode) => void
}) {
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState<{ top: number; right: number } | null>(null),
    root = useRef<HTMLDivElement>(null),
    menuList = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null)
  const modes = availableActions(user, actor)
  const place = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const menuHeight = menuList.current?.offsetHeight || 12 + (modes.length + 1) * 44
    const below = rect.bottom + 4
    // Flip above the trigger when the menu would overflow the viewport bottom,
    // then clamp so the whole menu stays inside the viewport.
    let top = below + menuHeight > window.innerHeight - 8 ? rect.top - menuHeight - 4 : below
    top = Math.min(Math.max(8, top), Math.max(8, window.innerHeight - menuHeight - 8))
    setPosition({ top, right: Math.max(8, window.innerWidth - rect.right) })
  }
  useLayoutEffect(() => {
    if (open) place()
  }, [open])
  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    // The menu is fixed; keep it anchored to the trigger while the page or table scrolls
    // instead of dismissing it (scrolling must not race with a click on a menu item).
    let frame = 0
    const reposition = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => place())
    }
    document.addEventListener('mousedown', outside)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])
  const toggle = () => {
    if (!open) place()
    setOpen((v) => !v)
  }
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next]?.focus({ preventScroll: true })
    } else if (e.key === 'Tab') setOpen(false)
  }
  return (
    <div className="admin-row-menu" ref={root} onKeyDown={open ? onKey : undefined}>
      <button
        ref={trigger}
        type="button"
        className="icon-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={'Thao tác với ' + user.displayName}
        onClick={toggle}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div
          ref={menuList}
          className="admin-row-menu-list"
          role="menu"
          aria-label={'Thao tác với ' + user.displayName}
          style={position ? { top: position.top, right: position.right } : undefined}
        >
          <Link role="menuitem" to={'/admin/users/' + user.id} onClick={() => setOpen(false)}>
            Xem chi tiết
          </Link>
          {modes.map((mode) => (
            <button
              key={mode}
              type="button"
              role="menuitem"
              className={mode === 'ban' && !isBanned(user) ? 'danger' : undefined}
              onClick={() => {
                setOpen(false)
                onPick(mode)
              }}
            >
              {actionLabel(mode, user)}
            </button>
          ))}
          {!modes.length && (
            <span className="admin-row-menu-note" role="none">
              {user.managedByEnv ? 'Quản lý bằng cấu hình máy chủ' : 'Không có thao tác khả dụng'}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

type BulkAction = 'ban' | 'unban' | 'revoke'
type BulkResult = { results: Array<{ id: string; ok: boolean; error?: string }>; succeeded: number; failed: number }

/** Ban/unban/revoke for up to 50 selected users, with the server's per-user result listed afterwards. */
export function BulkActionDialog({
  users,
  actor,
  open,
  onClose,
  onDone
}: {
  users: AdminUser[]
  actor: Actor
  open: boolean
  onClose: () => void
  onDone: () => void
}) {
  const action = useAction(),
    [result, setResult] = useState<BulkResult | null>(null),
    [kind, setKind] = useState<BulkAction>('ban')
  const admin = actor?.role === 'ADMIN'
  const names = new Map(users.map((u) => [u.id, u.displayName]))
  const close = () => {
    if (action.busy) return
    if (result) onDone()
    setResult(null)
    onClose()
  }
  return (
    <Modal open={open} onClose={close} title="Thao tác hàng loạt" description={`Đã chọn ${users.length} người dùng.`}>
      {result ? (
        <div className="admin-form">
          <p className="admin-info">
            Thành công {result.succeeded}, thất bại {result.failed}.
          </p>
          <ul className="admin-bulk-results" aria-label="Kết quả từng người dùng">
            {result.results.map((r) => (
              <li key={r.id} className={r.ok ? '' : 'field-error'}>
                <strong>{names.get(r.id) ?? r.id}</strong>: {r.ok ? 'xong' : r.error}
              </li>
            ))}
          </ul>
          <div className="admin-editor-actions">
            <Button type="button" onClick={close}>
              Đóng
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget))
            void action.run(async () => {
              const body: Record<string, unknown> = {
                action: kind,
                ids: users.map((u) => u.id),
                reason: data.reason
              }
              if (kind === 'ban') body.days = Number(data.days)
              setResult(await platformApi<BulkResult>('/admin/users-bulk', body))
              await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin') })
            })
          }}
        >
          <label>
            Thao tác
            <select value={kind} onChange={(e) => setKind(e.target.value as BulkAction)}>
              <option value="ban">Khóa tài khoản</option>
              <option value="unban">Mở khóa</option>
              {admin && <option value="revoke">Thu hồi phiên</option>}
            </select>
          </label>
          {kind === 'ban' && (
            <label>
              Thời hạn
              <select name="days" defaultValue="7">
                <option value="1">1 ngày</option>
                <option value="7">7 ngày</option>
                <option value="30">30 ngày</option>
                <option value="365">365 ngày</option>
              </select>
            </label>
          )}
          <p className="admin-info">
            Tài khoản không áp dụng được (quản trị viên, khách, chính bạn…) sẽ được bỏ qua và báo lý do.
          </p>
          <label>
            Lý do
            <textarea name="reason" minLength={3} maxLength={300} rows={3} required />
          </label>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <div className="admin-editor-actions">
            <Button type="button" variant="secondary" disabled={action.busy} onClick={close}>
              Hủy
            </Button>
            <Button variant="danger" busy={action.busy}>
              Áp dụng cho {users.length} người
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}