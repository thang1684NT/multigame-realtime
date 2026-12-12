import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { AdminUserDetail as Detail } from '@multigame/contracts/admin'
import { ArrowLeft, Pencil, Shield, Ban, KeyRound, Wallet } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { useAppStore } from '../../../stores/app.store'
import { Avatar } from '../../../components/common/Avatar'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { platformApi } from '../../../services/api'
import { queryClient } from '../../../lib/query-client'
import { toast } from '../../../stores/feedback.store'
import { AdminHeading, dateTime, roleLabel } from './AdminShared'
export default function AdminUserDetail() {
  const { id } = useParams(),
    query = useApiQuery<Detail>('admin-user-detail', '/admin/users/' + id),
    actor = useAppStore((s) => s.account),
    action = useAction()
  const [mode, setMode] = useState<'profile' | 'role' | 'ban' | 'revoke' | null>(null),
    user = query.data?.user,
    isAdmin = actor?.role === 'ADMIN'
  if (query.isLoading) return <Loading />
  if (query.error || !user)
    return (
      <ErrorState
        message={query.error?.message || 'Không tìm thấy người dùng.'}
        retry={() => void query.refetch()}
      />
    )
  const protectedUser = user.managedByEnv,
    banned = Boolean(user.bannedUntil && new Date(user.bannedUntil) > new Date()),
    self = user.id === actor?.id
  return (
    <>
      <Link className="admin-back" to="/admin/users">
        <ArrowLeft size={15} />
        Người dùng
      </Link>
      <AdminHeading
        title={user.displayName}
        description={'@' + (user.username || 'khách') + ' · ' + user.id}
        action={
          isAdmin &&
          !user.isGuest && (
            <Link className="btn secondary" to={'/admin/wallets?accountId=' + id}>
              <Wallet size={16} />
              Mở ví & quà tặng
            </Link>
          )
        }
      />
      <div className="admin-user-detail-grid">
        <section className="surface admin-section admin-profile-summary">
          <Avatar name={user.displayName} src={user.avatarUrl} />
          <h2>{user.displayName}</h2>
          <span className="admin-role">{roleLabel(user.role)}</span>
          <dl>
            <dt>Email</dt>
            <dd>{user.email || '—'}</dd>
            <dt>Ngày tham gia</dt>
            <dd>{dateTime(user.createdAt)}</dd>
            <dt>Loại tài khoản</dt>
            <dd>{user.isGuest ? 'Khách' : 'Đã đăng ký'}</dd>
            <dt>Trạng thái</dt>
            <dd>
              {banned
                ? 'Khóa đến ' + dateTime(user.bannedUntil)
                : user.online
                  ? 'Trực tuyến'
                  : 'Ngoại tuyến'}
            </dd>
          </dl>
          {protectedUser && (
            <p className="admin-info">
              Tài khoản này được quản lý từ cấu hình máy chủ. Thay đổi hồ sơ, mật khẩu và quyền qua
              cấu hình môi trường.
            </p>
          )}
          {!protectedUser && (
            <div className="admin-user-actions">
              {isAdmin && (
                <>
                  <Button variant="secondary" onClick={() => setMode('profile')}>
                    <Pencil size={15} />
                    Sửa hồ sơ
                  </Button>
                  {!user.isGuest && !self && (
                    <Button variant="secondary" onClick={() => setMode('role')}>
                      <Shield size={15} />
                      Đổi vai trò
                    </Button>
                  )}
                  {!self && (
                    <Button variant="secondary" onClick={() => setMode('revoke')}>
                      <KeyRound size={15} />
                      Thu hồi phiên
                    </Button>
                  )}
                </>
              )}
              {user.role === 'PLAYER' && !user.isGuest && !self && (
                <Button variant={banned ? 'secondary' : 'danger'} onClick={() => setMode('ban')}>
                  <Ban size={15} />
                  {banned ? 'Mở khóa' : 'Khóa tài khoản'}
                </Button>
              )}
            </div>
          )}
        </section>
        <div className="admin-detail-sections">
          <section className="surface admin-section">
            <h2>Thống kê trò chơi</h2>
            <div className="admin-rating-grid">
              {['CHESS', 'CARO', 'PICTIONARY'].map((game) => {
                const r = query.data?.ratings.find((r) => r.game === game)
                return (
                  <div key={game}>
                    <span>
                      {{ CHESS: 'Cờ vua', CARO: 'Caro', PICTIONARY: 'Vẽ đoán chữ' }[game]}
                    </span>
                    <strong>
                      {r?.rating ?? 1000} <small>Elo</small>
                    </strong>
                    <p>
                      {r?.played ?? 0} trận · {r?.wins ?? 0} thắng · {r?.losses ?? 0} thua ·{' '}
                      {r?.draws ?? 0} hòa
                    </p>
                  </div>
                )
              })}
            </div>
          </section>
          <section className="surface admin-section">
            <div className="admin-section-heading">
              <h2>Trận đấu gần đây</h2>
              <Link to={'/admin/matches?accountId=' + id}>Tất cả trận</Link>
            </div>
            {query.data?.recentMatches.length ? (
              query.data.recentMatches.map((m) => (
                <Link className="admin-list-row" to={'/admin/matches/' + m.id} key={m.id}>
                  <strong>{m.game}</strong>
                  <span className="admin-status">{m.status}</span>
                  <small>{dateTime(m.endedAt)}</small>
                </Link>
              ))
            ) : (
              <p className="hint">Chưa có trận đấu.</p>
            )}
          </section>
          <section className="surface admin-section">
            <div className="admin-section-heading">
              <h2>Lịch sử quản trị</h2>
              <Link to={'/admin/audit?targetId=' + id}>Toàn bộ nhật ký</Link>
            </div>
            {query.data?.audit.length ? (
              query.data.audit.map((a) => (
                <div className="admin-list-row" key={a.id}>
                  <strong>{a.action}</strong>
                  <span>{a.actorName}</span>
                  <small>{dateTime(a.createdAt)}</small>
                </div>
              ))
            ) : (
              <p className="hint">Chưa có hoạt động liên quan.</p>
            )}
            <Link className="admin-inline-link" to={'/admin/reports?targetId=' + id}>
              Xem báo cáo liên quan đến người dùng
            </Link>
          </section>
        </div>
      </div>
      <Modal
        open={Boolean(mode)}
        onClose={() => !action.busy && setMode(null)}
        title={
          {
            profile: 'Chỉnh sửa hồ sơ',
            role: 'Đổi vai trò',
            ban: banned ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
            revoke: 'Thu hồi tất cả phiên đăng nhập'
          }[mode ?? 'profile']
        }
        description={'Đối tượng: ' + user.displayName + ' (@' + user.username + ')'}
      >
        <form
          key={mode}
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget))
            const body: Record<string, unknown> = { ...data }
            if (mode === 'ban') body.days = Number(data.days)
            if (mode === 'profile') body.email = data.email || null
            void action.run(async () => {
              await platformApi(
                '/admin/users/' + id + '/' + mode,
                body,
                mode === 'profile' || mode === 'role' ? 'PATCH' : 'POST'
              )
              await queryClient.invalidateQueries({
                predicate: (q) => String(q.queryKey[0]).startsWith('admin')
              })
              setMode(null)
              toast('Đã cập nhật người dùng.')
            })
          }}
        >
          {mode === 'profile' && (
            <>
              <label>
                Tên hiển thị
                <input
                  name="displayName"
                  defaultValue={user.displayName}
                  minLength={2}
                  maxLength={24}
                  required
                />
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
              <p className="admin-info">
                Thay đổi quyền sẽ thu hồi các phiên hiện tại. Người dùng cần đăng nhập lại.
              </p>
            </>
          )}
          {mode === 'ban' && (
            <>
              <label>
                Thời hạn
                <select name="days" defaultValue={banned ? '0' : '7'}>
                  {(banned
                    ? [[0, 'Mở khóa ngay']]
                    : [
                        [1, '1 ngày'],
                        [7, '7 ngày'],
                        [30, '30 ngày'],
                        [365, '365 ngày']
                      ]
                  ).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <p className="admin-info">
                Khóa tài khoản sẽ thu hồi phiên và ngắt kết nối đang hoạt động.
              </p>
            </>
          )}
          {mode === 'revoke' && (
            <p className="admin-info">Tất cả thiết bị của người dùng sẽ phải đăng nhập lại.</p>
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
            <Button
              type="button"
              variant="secondary"
              disabled={action.busy}
              onClick={() => setMode(null)}
            >
              Hủy
            </Button>
            <Button busy={action.busy}>Xác nhận</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
