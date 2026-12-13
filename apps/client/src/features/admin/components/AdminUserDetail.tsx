import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { AdminAudit as Audit, AdminPage, AdminUserDetail as Detail } from '@multigame/contracts/admin'
import type { Match } from '../../game/types'
import { ArrowLeft, Pencil, Shield, Ban, KeyRound, LockKeyhole, Wallet } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAppStore } from '../../../stores/app.store'
import { Avatar } from '../../../components/common/Avatar'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { AdminHeading, Pagination, dateTime, roleLabel } from './AdminShared'
import { appealStatusLabel, auditActionLabel, gameLabel, matchStatusLabel } from '../labels'
import {
  actionLabel,
  availableActions,
  isBanned,
  UserActionDialog,
  type UserActionMode
} from './AdminUserActions'

const icons = { profile: Pencil, role: Shield, revoke: KeyRound, ban: Ban, password: LockKeyhole }
const PAGE_SIZE = 5

export default function AdminUserDetail() {
  const { id } = useParams(),
    [params, setParams] = useSearchParams(),
    query = useApiQuery<Detail>('admin-user-detail', '/admin/users/' + id),
    actor = useAppStore((s) => s.account)
  const matchesPage = Math.max(1, Number(params.get('matchesPage')) || 1),
    auditPage = Math.max(1, Number(params.get('auditPage')) || 1),
    matches = useApiQuery<AdminPage<Match>>(
      'admin-user-matches',
      '/admin/matches?' +
        new URLSearchParams({
          accountId: id || '',
          page: String(matchesPage),
          pageSize: String(PAGE_SIZE)
        }),
      !!id
    ),
    audit = useApiQuery<AdminPage<Audit>>(
      'admin-user-audit',
      '/admin/audit?' +
        new URLSearchParams({
          targetId: id || '',
          page: String(auditPage),
          pageSize: String(PAGE_SIZE)
        }),
      !!id
    )
  const [mode, setMode] = useState<UserActionMode | null>(null),
    user = query.data?.user,
    isAdmin = actor?.role === 'ADMIN'
  const setPage = (key: 'matchesPage' | 'auditPage', page: number) =>
    setParams(
      (p) => {
        if (page > 1) p.set(key, String(page))
        else p.delete(key)
        return p
      },
      { replace: true }
    )
  if (query.isLoading) return <Loading />
  if (query.error || !user)
    return (
      <ErrorState
        message={query.error?.message || 'Không tìm thấy người dùng.'}
        retry={() => void query.refetch()}
      />
    )
  const banned = isBanned(user),
    self = user.id === actor?.id,
    modes = availableActions(user, actor)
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
          {user.managedByEnv && (
            <p className="admin-info">
              Tài khoản này được quản lý từ cấu hình máy chủ. Thay đổi hồ sơ, mật khẩu và quyền qua
              cấu hình môi trường.
            </p>
          )}
          {self && !user.managedByEnv && (
            <p className="admin-info">Đây là tài khoản của bạn. Cập nhật hồ sơ ở trang hồ sơ cá nhân.</p>
          )}
          {isAdmin && user.role === 'ADMIN' && !self && !user.managedByEnv && (
            <p className="admin-info">Hồ sơ và email của quản trị viên khác không sửa được tại đây.</p>
          )}
          {modes.length > 0 && (
            <div className="admin-user-actions">
              {modes.map((m) => {
                const Icon = icons[m]
                return (
                  <Button
                    key={m}
                    variant={m === 'ban' && !banned ? 'danger' : 'secondary'}
                    onClick={() => setMode(m)}
                  >
                    <Icon size={15} />
                    {actionLabel(m, user)}
                  </Button>
                )
              })}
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
                    <span>{gameLabel(game)}</span>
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
            {matches.isLoading ? (
              <Loading label="Đang tải trận đấu…" />
            ) : matches.error ? (
              <ErrorState message={matches.error.message} retry={() => void matches.refetch()} />
            ) : matches.data?.items.length ? (
              <>
                {matches.data.items.map((m) => (
                  <Link className="admin-list-row" to={'/admin/matches/' + m.id} key={m.id}>
                    <strong>{gameLabel(m.game)}</strong>
                    <span className="admin-status">{matchStatusLabel(m.status)}</span>
                    <small>{dateTime(m.endedAt)}</small>
                  </Link>
                ))}
                <Pagination
                  page={matches.data.page}
                  pageSize={matches.data.pageSize}
                  total={matches.data.total}
                  onChange={(page) => setPage('matchesPage', page)}
                />
              </>
            ) : (
              <p className="hint">Chưa có trận đấu.</p>
            )}
          </section>
          <section className="surface admin-section">
            <div className="admin-section-heading">
              <h2>Lịch sử quản trị</h2>
              <Link to={'/admin/audit?targetId=' + id}>Toàn bộ nhật ký</Link>
            </div>
            {audit.isLoading ? (
              <Loading label="Đang tải lịch sử quản trị…" />
            ) : audit.error ? (
              <ErrorState message={audit.error.message} retry={() => void audit.refetch()} />
            ) : audit.data?.items.length ? (
              <>
                {audit.data.items.map((a) => (
                  <div className="admin-list-row" key={a.id}>
                    <strong>{auditActionLabel(a.action)}</strong>
                    <span>{a.actorName}</span>
                    <small>{dateTime(a.createdAt)}</small>
                  </div>
                ))}
                <Pagination
                  page={audit.data.page}
                  pageSize={audit.data.pageSize}
                  total={audit.data.total}
                  onChange={(page) => setPage('auditPage', page)}
                />
              </>
            ) : (
              <p className="hint">Chưa có hoạt động liên quan.</p>
            )}
            <Link className="admin-inline-link" to={'/admin/reports?targetId=' + id}>
              Xem báo cáo liên quan đến người dùng
            </Link>
          </section>
          <section className="surface admin-section" aria-labelledby="ban-history-heading">
            <div className="admin-section-heading">
              <h2 id="ban-history-heading">Lịch sử khóa</h2>
              {query.data && query.data.banHistory.some((b) => b.kind === 'BAN') && (
                <span className="admin-status">Gợi ý lần khóa tiếp: {query.data.suggestedBanDays} ngày</span>
              )}
            </div>
            {query.data?.banHistory.length ? (
              <ol className="admin-ban-history">
                {query.data.banHistory.map((b, n) => (
                  <li key={n} className={b.kind === 'BAN' ? 'ban' : 'unban'}>
                    <strong>{b.kind === 'BAN' ? `Khóa ${b.days} ngày` : 'Mở khóa'}</strong>
                    <span>
                      {b.actorName} · {dateTime(b.at)}
                    </span>
                    {b.reason && <p>{b.reason}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">Chưa từng bị khóa.</p>
            )}
            <h3>Kháng cáo</h3>
            {query.data?.appeals === null ? (
              <p className="hint">Chức năng kháng cáo chưa sẵn sàng (cơ sở dữ liệu chưa cập nhật).</p>
            ) : query.data?.appeals?.length ? (
              query.data.appeals.map((a) => (
                <div className="admin-list-row" key={a.id}>
                  <strong>{appealStatusLabel(a.status)}</strong>
                  <span className="admin-wrap">{a.text.slice(0, 120)}</span>
                  <small>{dateTime(a.createdAt)}</small>
                </div>
              ))
            ) : (
              <p className="hint">Chưa có kháng cáo.</p>
            )}
            {query.data?.appeals?.some((a) => a.status === 'PENDING') && (
              <Link className="admin-inline-link" to="/admin/appeals?status=PENDING">
                Xử lý kháng cáo đang chờ
              </Link>
            )}
          </section>
        </div>
      </div>
      <UserActionDialog
        user={user}
        mode={mode}
        onClose={() => setMode(null)}
        suggestedDays={query.data?.banHistory.some((b) => b.kind === 'BAN') ? query.data.suggestedBanDays : undefined}
      />
    </>
  )
}
