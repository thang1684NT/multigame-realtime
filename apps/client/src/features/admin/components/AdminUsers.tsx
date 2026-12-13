import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpDown, Plus, Search } from 'lucide-react'
import type { AdminPage, AdminUser } from '@multigame/contracts/admin'
import { Avatar } from '../../../components/common/Avatar'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { useAppStore } from '../../../stores/app.store'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { AdminHeading, ExportButton, Pagination, roleLabel } from './AdminShared'
import {
  BulkActionDialog,
  UserActionDialog,
  UserRowMenu,
  availableActions,
  type UserActionMode
} from './AdminUserActions'

const MAX_BULK = 50
export default function AdminUsers() {
  const [params, setParams] = useSearchParams(),
    [text, setText] = useState(params.get('q') || ''),
    [create, setCreate] = useState(false),
    [target, setTarget] = useState<{ user: AdminUser; mode: UserActionMode } | null>(null),
    [selected, setSelected] = useState<Map<string, AdminUser>>(new Map()),
    [bulk, setBulk] = useState(false),
    action = useAction()
  const actor = useAppStore((s) => s.account),
    isAdmin = actor?.role === 'ADMIN',
    page = Number(params.get('page') || 1)
  const kind = params.get('kind') || 'registered'
  const apiParams = new URLSearchParams({ ...Object.fromEntries(params), pageSize: '20' })
  if (kind === 'all') apiParams.delete('kind')
  else apiParams.set('kind', kind)
  const query = useApiQuery<AdminPage<AdminUser>>('admin-users', '/admin/users?' + apiParams)
  // Only rows where ban or revoke is allowed can be selected; selection survives paging, up to 50.
  const selectable = (u: AdminUser) => availableActions(u, actor).some((m) => m === 'ban' || m === 'revoke')
  const toggle = (u: AdminUser) =>
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(u.id)) next.delete(u.id)
      else if (next.size < MAX_BULK) next.set(u.id, u)
      else toast(`Chỉ chọn tối đa ${MAX_BULK} người dùng mỗi lần.`, 'error')
      return next
    })
  const pageRows = (query.data?.items ?? []).filter(selectable)
  const allOnPage = pageRows.length > 0 && pageRows.every((u) => selected.has(u.id))
  const togglePage = () =>
    setSelected((prev) => {
      const next = new Map(prev)
      if (allOnPage) pageRows.forEach((u) => next.delete(u.id))
      else for (const u of pageRows) if (next.size < MAX_BULK) next.set(u.id, u)
      return next
    })
  useEffect(() => {
    setText(params.get('q') || '')
  }, [params])
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text !== (params.get('q') || ''))
        setParams(
          (p) => {
            if (text) p.set('q', text)
            else p.delete('q')
            p.delete('page')
            return p
          },
          { replace: true }
        )
    }, 300)
    return () => clearTimeout(timer)
  }, [text, params, setParams])
  const filter = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      p.delete('page')
      return p
    })
  return (
    <>
      <AdminHeading
        title="Người dùng"
        description="Tra cứu tài khoản, theo dõi hoạt động và quản lý quyền truy cập."
        action={
          isAdmin && (
            <div className="admin-inline-actions">
              <ExportButton kind="users" params={apiParams} />
              <Button onClick={() => setCreate(true)}>
                <Plus size={17} />
                Tạo tài khoản
              </Button>
            </div>
          )
        }
      />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm người dùng"
            placeholder="Tên, username hoặc email…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <select
          aria-label="Vai trò"
          value={params.get('role') || ''}
          onChange={(e) => filter('role', e.target.value)}
        >
          <option value="">Mọi vai trò</option>
          {['PLAYER', 'MODERATOR', 'ADMIN'].map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
        <select
          aria-label="Loại tài khoản"
          value={kind}
          onChange={(e) => filter('kind', e.target.value)}
        >
          <option value="registered">Đã đăng ký</option>
          <option value="all">Mọi tài khoản</option>
          <option value="guest">Khách</option>
        </select>
        <select
          aria-label="Trạng thái"
          value={params.get('status') || ''}
          onChange={(e) => filter('status', e.target.value)}
        >
          <option value="">Mọi trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="banned">Đang khóa</option>
          <option value="online">Trực tuyến</option>
          <option value="offline">Ngoại tuyến</option>
        </select>
        <label className="admin-date-filter">
          Tạo từ ngày
          <input
            type="date"
            value={params.get('createdFrom') || ''}
            max={params.get('createdTo') || undefined}
            onChange={(e) => filter('createdFrom', e.target.value)}
          />
        </label>
        <label className="admin-date-filter">
          Đến ngày
          <input
            type="date"
            value={params.get('createdTo') || ''}
            min={params.get('createdFrom') || undefined}
            onChange={(e) => filter('createdTo', e.target.value)}
          />
        </label>
      </div>
      {selected.size > 0 && (
        <div className="admin-bulk-bar surface" role="region" aria-label="Thao tác hàng loạt">
          <span>Đã chọn {selected.size} người dùng</span>
          <Button type="button" variant="secondary" onClick={() => setSelected(new Map())}>
            Bỏ chọn
          </Button>
          <Button type="button" variant="danger" onClick={() => setBulk(true)}>
            Thao tác hàng loạt…
          </Button>
        </div>
      )}
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState
            title="Không tìm thấy người dùng"
            description="Thử thay đổi từ khóa hoặc bộ lọc."
          />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-check-cell">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả người dùng có thể thao tác trên trang này"
                      checked={allOnPage}
                      disabled={!pageRows.length}
                      onChange={togglePage}
                    />
                  </th>
                  <th>
                    <button onClick={() => filter('sort', 'displayName')}>
                      Người dùng
                      <ArrowUpDown size={12} />
                    </button>
                  </th>
                  {isAdmin && <th>Email</th>}
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Xu / Skin</th>
                  <th>
                    <button
                      onClick={() =>
                        setParams((p) => {
                          p.set('sort', 'createdAt')
                          p.set('direction', p.get('direction') === 'asc' ? 'desc' : 'asc')
                          p.delete('page')
                          return p
                        })
                      }
                    >
                      Ngày tham gia
                      <ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((user) => (
                  <tr key={user.id}>
                    <td className="admin-check-cell">
                      {selectable(user) && (
                        <input
                          type="checkbox"
                          aria-label={'Chọn ' + user.displayName}
                          checked={selected.has(user.id)}
                          onChange={() => toggle(user)}
                        />
                      )}
                    </td>
                    <td>
                      <Link className="admin-user-cell" to={'/admin/users/' + user.id}>
                        <Avatar name={user.displayName} src={user.avatarUrl} />
                        <span>
                          <strong>{user.displayName}</strong>
                          <small>
                            {user.isGuest ? 'Phiên khách' : '@' + user.username}
                            {user.managedByEnv && ' · Cấu hình máy chủ'}
                          </small>
                        </span>
                      </Link>
                    </td>
                    {isAdmin && <td className="muted">{user.email || '—'}</td>}
                    <td>
                      <span className={'admin-role role-' + user.role.toLowerCase()}>
                        {roleLabel(user.role)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`admin-status ${user.bannedUntil && new Date(user.bannedUntil) > new Date() ? 'danger' : user.online ? 'success' : ''}`}
                      >
                        {user.bannedUntil && new Date(user.bannedUntil) > new Date()
                          ? 'Đang khóa'
                          : user.online
                            ? 'Trực tuyến'
                            : 'Ngoại tuyến'}
                      </span>
                    </td>
                    <td>
                      {user.balance.toLocaleString('vi-VN')}{' '}
                      <small className="muted">Vàng · {user.ownedSkins} skin</small>
                    </td>
                    <td className="muted">
                      {new Date(user.createdAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td>
                      <UserRowMenu
                        user={user}
                        actor={actor}
                        onPick={(mode) => setTarget({ user, mode })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={20}
          total={query.data?.total ?? 0}
          onChange={(n) =>
            setParams((p) => {
              p.set('page', String(n))
              return p
            })
          }
        />
      </section>
      {target && (
        <UserActionDialog user={target.user} mode={target.mode} onClose={() => setTarget(null)} />
      )}
      <BulkActionDialog
        open={bulk}
        users={[...selected.values()]}
        actor={actor}
        onClose={() => setBulk(false)}
        onDone={() => setSelected(new Map())}
      />
      <Modal
        open={create}
        onClose={() => !action.busy && setCreate(false)}
        title="Tạo tài khoản"
        description="Tài khoản được tạo có thể đăng nhập ngay bằng mật khẩu đã đặt."
      >
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget))
            if (!data.email) delete data.email
            void action.run(async () => {
              await platformApi('/admin/users', data)
              await query.refetch()
              setCreate(false)
              toast('Đã tạo tài khoản.')
            })
          }}
        >
          <label>
            Username
            <input name="username" pattern="[a-z0-9_]{3,24}" required autoComplete="off" />
          </label>
          <label>
            Tên hiển thị
            <input name="displayName" minLength={2} maxLength={24} required />
          </label>
          <label>
            Email
            <input name="email" type="email" />
          </label>
          <label>
            Mật khẩu
            <input
              name="password"
              type="password"
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            Vai trò
            <select name="role">
              <option value="PLAYER">Người chơi</option>
              <option value="MODERATOR">Điều hành viên</option>
            </select>
          </label>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <Button busy={action.busy}>Tạo tài khoản</Button>
        </form>
      </Modal>
    </>
  )
}
