import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, ArrowUpDown, Ban, Eye, LayoutGrid, Plus, Search, ShieldCheck, UserPlus, X } from 'lucide-react'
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
import { AdminHeading, ExportButton, Pagination, dateTime, roleLabel, shortId } from './AdminShared'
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
    [quickUser, setQuickUser] = useState<AdminUser | null>(null),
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
    if (params.get('create') === '1') {
      setCreate(true)
      setParams(
        (p) => {
          p.delete('create')
          return p
        },
        { replace: true }
      )
    }
  }, [params, setParams])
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
  useEffect(() => {
    if (!quickUser) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuickUser(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [quickUser])
  const filter = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      p.delete('page')
      return p
    })
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })
  const applyView = (updates: Record<string, string>) => setParams(new URLSearchParams(updates))
  const views = [
    {
      label: 'Tất cả',
      icon: LayoutGrid,
      active:
        params.get('kind') === 'all' &&
        !params.get('role') &&
        !params.get('status') &&
        !params.get('createdFrom') &&
        !params.get('createdTo'),
      run: () => applyView({ kind: 'all' })
    },
    {
      label: 'Đang trực tuyến',
      icon: Activity,
      active: params.get('status') === 'online',
      run: () => applyView({ status: 'online' })
    },
    {
      label: 'Đang bị khóa',
      icon: Ban,
      active: params.get('status') === 'banned',
      run: () => applyView({ status: 'banned' })
    },
    {
      label: 'Mới hôm nay',
      icon: UserPlus,
      active: params.get('createdFrom') === today,
      run: () => applyView({ kind: 'registered', createdFrom: today, createdTo: today })
    },
    {
      label: 'Quản trị',
      icon: ShieldCheck,
      active: params.get('role') === 'ADMIN',
      run: () => applyView({ role: 'ADMIN' })
    }
  ]
  const sortValue = `${params.get('sort') || 'createdAt'}:${params.get('direction') || 'desc'}`
  const sortLabels: Record<string, string> = {
    'createdAt:desc': 'Mới tạo nhất',
    'createdAt:asc': 'Cũ nhất',
    'displayName:asc': 'Tên A → Z',
    'displayName:desc': 'Tên Z → A',
    'username:asc': 'Username A → Z',
    'username:desc': 'Username Z → A'
  }
  const setSort = (value: string) => {
    const [sort, direction] = value.split(':')
    setParams((p) => {
      p.set('sort', sort)
      p.set('direction', direction)
      p.delete('page')
      return p
    })
  }
  const formatDay = (value: string) => new Date(value + 'T00:00:00').toLocaleDateString('vi-VN')
  const statusLabels: Record<string, string> = {
    active: 'Đang hoạt động',
    banned: 'Đang khóa',
    online: 'Trực tuyến',
    offline: 'Ngoại tuyến'
  }
  const kindLabels: Record<string, string> = {
    all: 'Mọi tài khoản',
    guest: 'Khách',
    registered: 'Đã đăng ký'
  }
  const chips: { label: string; clear: () => void }[] = []
  if (params.get('q'))
    chips.push({ label: 'Tìm “' + params.get('q') + '”', clear: () => filter('q', '') })
  if (params.get('role'))
    chips.push({
      label: 'Vai trò: ' + roleLabel(params.get('role') as string),
      clear: () => filter('role', '')
    })
  if (params.get('status'))
    chips.push({
      label: 'Trạng thái: ' + (statusLabels[params.get('status') as string] ?? params.get('status')),
      clear: () => filter('status', '')
    })
  if (params.get('kind') && params.get('kind') !== 'registered')
    chips.push({
      label: 'Loại: ' + (kindLabels[params.get('kind') as string] ?? params.get('kind')),
      clear: () => filter('kind', '')
    })
  if (params.get('createdFrom'))
    chips.push({
      label: 'Từ ngày ' + formatDay(params.get('createdFrom') as string),
      clear: () => filter('createdFrom', '')
    })
  if (params.get('createdTo'))
    chips.push({
      label: 'Đến ngày ' + formatDay(params.get('createdTo') as string),
      clear: () => filter('createdTo', '')
    })
  if (params.get('sort'))
    chips.push({
      label: 'Sắp xếp: ' + (sortLabels[sortValue] ?? sortValue),
      clear: () =>
        setParams((p) => {
          p.delete('sort')
          p.delete('direction')
          p.delete('page')
          return p
        })
    })
  const quickBanned = Boolean(
    quickUser?.bannedUntil && new Date(quickUser.bannedUntil) > new Date()
  )
  const quickStatus = !quickUser
    ? ''
    : quickBanned
      ? 'Đang khóa'
      : quickUser.online
        ? 'Trực tuyến'
        : 'Ngoại tuyến'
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
      <div className="admin-saved-views" role="group" aria-label="Chế độ xem đã lưu">
        {views.map((view) => (
          <button
            key={view.label}
            type="button"
            className={view.active ? 'admin-view-tab active' : 'admin-view-tab'}
            aria-pressed={view.active}
            onClick={view.run}
          >
            <view.icon size={14} />
            {view.label}
            {view.label === 'Tất cả' && query.data && (
              <span className="admin-view-count">{query.data.total.toLocaleString('vi-VN')}</span>
            )}
          </button>
        ))}
      </div>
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
      {chips.length > 0 && (
        <div className="admin-filter-chips">
          <span>Đang áp dụng</span>
          {chips.map((chip) => (
            <span className="admin-chip" key={chip.label}>
              {chip.label}
              <button type="button" aria-label={'Bỏ lọc ' + chip.label} onClick={chip.clear}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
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
        <div className="admin-table-toolbar">
          <span className="admin-result-count">
            <strong>{(query.data?.total ?? 0).toLocaleString('vi-VN')}</strong> người dùng
          </span>
          <span className="admin-toolbar-spacer" />
          <select
            aria-label="Sắp xếp người dùng"
            value={sortValue}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="createdAt:desc">Mới tạo nhất</option>
            <option value="createdAt:asc">Cũ nhất</option>
            <option value="displayName:asc">Tên A → Z</option>
            <option value="displayName:desc">Tên Z → A</option>
            <option value="username:asc">Username A → Z</option>
          </select>
        </div>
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
            <table className="admin-table admin-users-table">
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
                  {isAdmin && <th className="admin-col-email">Email</th>}
                  <th className="admin-col-role">Vai trò</th>
                  <th>Trạng thái</th>
                  <th className="admin-col-balance">Số dư (xu) / Skin</th>
                  <th className="admin-col-joined">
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
                  <tr key={user.id} className={selected.has(user.id) ? 'admin-row-selected' : undefined}>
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
                    {isAdmin && <td className="muted admin-col-email">{user.email || '—'}</td>}
                    <td className="admin-col-role">
                      <span className={'admin-role role-' + user.role.toLowerCase()}>
                        {roleLabel(user.role)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`admin-status ${user.bannedUntil && new Date(user.bannedUntil) > new Date() ? 'danger' : user.online ? 'success' : ''}`}
                      >
                        <i aria-hidden="true" />
                        {user.bannedUntil && new Date(user.bannedUntil) > new Date()
                          ? 'Đang khóa'
                          : user.online
                            ? 'Trực tuyến'
                            : 'Ngoại tuyến'}
                      </span>
                    </td>
                    <td className="admin-col-balance">
                      {user.balance.toLocaleString('vi-VN')}{' '}
                      <small className="muted">Vàng · {user.ownedSkins} skin</small>
                    </td>
                    <td className="muted admin-col-joined">
                      {new Date(user.createdAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td>
                      <span className="admin-row-actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={'Xem nhanh ' + user.displayName}
                          onClick={() => setQuickUser(user)}
                        >
                          <Eye size={15} />
                        </button>
                        <UserRowMenu
                          user={user}
                          actor={actor}
                          onPick={(mode) => setTarget({ user, mode })}
                        />
                      </span>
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
      {quickUser && (
        <>
          <div className="admin-drawer-backdrop" onClick={() => setQuickUser(null)} aria-hidden="true" />
          <aside
            className="admin-quick-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={'Hồ sơ nhanh ' + quickUser.displayName}
          >
            <div className="admin-drawer-head">
              <span>Hồ sơ nhanh</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Đóng hồ sơ nhanh"
                onClick={() => setQuickUser(null)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="admin-drawer-body">
              <div className="admin-drawer-identity">
                <Avatar name={quickUser.displayName} src={quickUser.avatarUrl} online={quickUser.online} />
                <div>
                  <h2>{quickUser.displayName}</h2>
                  <p title={quickUser.id}>
                    @{quickUser.username || 'khách'} · ID {shortId(quickUser.id)}
                  </p>
                  <div className="admin-drawer-tags">
                    <span className={'admin-status ' + (quickBanned ? 'danger' : quickUser.online ? 'success' : '')}>
                      <i aria-hidden="true" />
                      {quickStatus}
                    </span>
                    <span className={'admin-role role-' + quickUser.role.toLowerCase()}>
                      {roleLabel(quickUser.role)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="admin-drawer-stats">
                <div className="admin-drawer-stat">
                  <span>Số dư</span>
                  <strong>{quickUser.balance.toLocaleString('vi-VN')} xu</strong>
                </div>
                <div className="admin-drawer-stat">
                  <span>Skin sở hữu</span>
                  <strong>{quickUser.ownedSkins}</strong>
                </div>
                <div className="admin-drawer-stat">
                  <span>Ngày tham gia</span>
                  <strong>{new Date(quickUser.createdAt).toLocaleDateString('vi-VN')}</strong>
                </div>
                <div className="admin-drawer-stat">
                  <span>Trạng thái</span>
                  <strong>{quickStatus}</strong>
                </div>
              </div>
              <div className="admin-drawer-section">
                <h3>Liên hệ &amp; phiên</h3>
                <dl>
                  {isAdmin && (
                    <div className="admin-drawer-row">
                      <dt>Email</dt>
                      <dd>{quickUser.email || '—'}</dd>
                    </div>
                  )}
                  <div className="admin-drawer-row">
                    <dt>Loại tài khoản</dt>
                    <dd>{quickUser.isGuest ? 'Khách' : 'Đã đăng ký'}</dd>
                  </div>
                  <div className="admin-drawer-row">
                    <dt>Vai trò</dt>
                    <dd>{roleLabel(quickUser.role)}</dd>
                  </div>
                  <div className="admin-drawer-row">
                    <dt>Ngày tham gia</dt>
                    <dd>{dateTime(quickUser.createdAt)}</dd>
                  </div>
                </dl>
                {quickUser.managedByEnv && (
                  <p className="admin-info">
                    Tài khoản này được quản lý từ cấu hình máy chủ.
                  </p>
                )}
              </div>
            </div>
            <div className="admin-drawer-foot">
              <Link className="btn primary" to={'/admin/users/' + quickUser.id}>
                Mở trang chi tiết
              </Link>
              {isAdmin && !quickUser.isGuest && (
                <Link className="btn secondary" to={'/admin/wallets?accountId=' + quickUser.id}>
                  Ví &amp; quà tặng
                </Link>
              )}
            </div>
          </aside>
        </>
      )}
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
