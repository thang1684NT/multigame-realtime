import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpDown, Plus, Search, ChevronRight } from 'lucide-react'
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
import { AdminHeading, Pagination, roleLabel } from './AdminShared'
export default function AdminUsers() {
  const [params, setParams] = useSearchParams(),
    [text, setText] = useState(params.get('q') || ''),
    [create, setCreate] = useState(false),
    action = useAction()
  const isAdmin = useAppStore((s) => s.account?.role === 'ADMIN'),
    page = Number(params.get('page') || 1)
  const kind = params.get('kind') || 'registered'
  const apiParams = new URLSearchParams({ ...Object.fromEntries(params), pageSize: '20' })
  if (kind === 'all') apiParams.delete('kind')
  else apiParams.set('kind', kind)
  const query = useApiQuery<AdminPage<AdminUser>>('admin-users', '/admin/users?' + apiParams)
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
            <Button onClick={() => setCreate(true)}>
              <Plus size={17} />
              Tạo tài khoản
            </Button>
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
      </div>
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
                    <span className="sr-only">Chi tiết</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((user) => (
                  <tr key={user.id}>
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
                      <small className="muted">xu · {user.ownedSkins} skin</small>
                    </td>
                    <td className="muted">
                      {new Date(user.createdAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td>
                      <Link
                        className="icon-button"
                        to={'/admin/users/' + user.id}
                        aria-label={'Chi tiết ' + user.displayName}
                      >
                        <ChevronRight size={17} />
                      </Link>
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
