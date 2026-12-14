import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { AdminAudit as Audit, AdminPage, AdminUserDetail as Detail } from '@multigame/contracts/admin'
import type { Match } from '../../game/types'
import {
  Activity,
  ArrowLeft,
  Ban,
  ChevronRight,
  Coins,
  Copy,
  Gift,
  KeyRound,
  LayoutGrid,
  LockKeyhole,
  Pencil,
  Shield,
  ShoppingBag,
  Swords,
  TrendingUp,
  Wallet
} from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { Avatar } from '../../../components/common/Avatar'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { Pagination, dateTime, roleLabel, shortId } from './AdminShared'
import {
  appealStatusLabel,
  auditActionLabel,
  gameLabel,
  matchStatusLabel,
  modeLabel,
  walletKindLabel
} from '../labels'
import {
  actionLabel,
  availableActions,
  isBanned,
  UserActionDialog,
  type UserActionMode
} from './AdminUserActions'

const icons = { profile: Pencil, role: Shield, revoke: KeyRound, ban: Ban, password: LockKeyhole }
const PAGE_SIZE = 5
const number = (n: number) => n.toLocaleString('vi-VN')
const TAB_KEYS = ['overview', 'matches', 'audit', 'bans', 'wallet'] as const
type TabKey = (typeof TAB_KEYS)[number]
type WalletEntry = {
  id: string
  amount: number
  balanceAfter: number
  kind: string
  reason: string
  createdAt: string
}

export default function AdminUserDetail() {
  const { id } = useParams(),
    [params, setParams] = useSearchParams(),
    query = useApiQuery<Detail>('admin-user-detail', '/admin/users/' + id),
    actor = useAppStore((s) => s.account)
  const matchesPage = Math.max(1, Number(params.get('matchesPage')) || 1),
    auditPage = Math.max(1, Number(params.get('auditPage')) || 1),
    walletPage = Math.max(1, Number(params.get('walletPage')) || 1),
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
  const rawTab = params.get('tab') || 'overview'
  const tab: TabKey = (TAB_KEYS as readonly string[]).includes(rawTab) ? (rawTab as TabKey) : 'overview'
  const showWallet = isAdmin && !!user && !user.isGuest
  const wallet = useApiQuery<AdminPage<WalletEntry>>(
    'admin-user-wallet',
    '/admin/wallets/transactions?' +
      new URLSearchParams({ accountId: id || '', page: String(walletPage), pageSize: '5' }),
    tab === 'wallet' && !!id && showWallet
  )
  const setPage = (key: 'matchesPage' | 'auditPage' | 'walletPage', page: number) =>
    setParams(
      (p) => {
        if (page > 1) p.set(key, String(page))
        else p.delete(key)
        return p
      },
      { replace: true }
    )
  const setTab = (key: TabKey) =>
    setParams(
      (p) => {
        if (key === 'overview') p.delete('tab')
        else p.set('tab', key)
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
  const ratingOf = (game: string) => query.data?.ratings.find((r) => r.game === game)
  const playedTotal = query.data?.ratings.reduce((sum, r) => sum + r.played, 0) ?? 0,
    winsTotal = query.data?.ratings.reduce((sum, r) => sum + r.wins, 0) ?? 0,
    winRate = playedTotal
      ? ((winsTotal / playedTotal) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%'
      : '—'
  const stats = [
    { label: 'Elo Cờ vua', icon: Swords, value: `${number(ratingOf('CHESS')?.rating ?? 1000)}` },
    { label: 'Elo Cờ tướng', icon: LayoutGrid, value: `${number(ratingOf('XIANGQI')?.rating ?? 1000)}` },
    { label: 'Tổng trận', icon: Activity, value: number(playedTotal) },
    { label: 'Tỷ lệ thắng', icon: TrendingUp, value: winRate },
    { label: 'Số dư', icon: Coins, value: `${number(user.balance)} xu` }
  ]
  const banCount = query.data
    ? query.data.banHistory.length + (query.data.appeals?.length ?? 0)
    : undefined
  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'overview', label: 'Tổng quan' },
    { key: 'matches', label: 'Trận đấu', count: matches.data?.total },
    { key: 'audit', label: 'Nhật ký', count: audit.data?.total },
    { key: 'bans', label: 'Khóa & kháng cáo', count: banCount },
    ...(showWallet ? [{ key: 'wallet' as TabKey, label: 'Ví & giao dịch' }] : [])
  ]

  const ratingsSection = (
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
                {r?.played ?? 0} trận · {r?.wins ?? 0} thắng · {r?.losses ?? 0} thua · {r?.draws ?? 0}{' '}
                hòa
              </p>
            </div>
          )
        })}
      </div>
    </section>
  )

  const matchesSection = (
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
              <span>{modeLabel(m.mode)}</span>
              <span className="admin-status">{matchStatusLabel(m.status)}</span>
              <small>{dateTime(m.endedAt)}</small>
              <ChevronRight size={14} />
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
  )

  const auditSection = (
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
  )

  const profileSection = (
    <section className="surface admin-section" aria-labelledby="admin-profile-info-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="admin-profile-info-heading">Hồ sơ</h2>
          <p>Thông tin định danh và phiên</p>
        </div>
      </div>
      <dl className="admin-profile-dl">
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
          Tài khoản này được quản lý từ cấu hình máy chủ. Thay đổi hồ sơ, mật khẩu và quyền qua cấu
          hình môi trường.
        </p>
      )}
      {self && !user.managedByEnv && (
        <p className="admin-info">Đây là tài khoản của bạn. Cập nhật hồ sơ ở trang hồ sơ cá nhân.</p>
      )}
      {isAdmin && user.role === 'ADMIN' && !self && !user.managedByEnv && (
        <p className="admin-info">Hồ sơ và email của quản trị viên khác không sửa được tại đây.</p>
      )}
    </section>
  )

  const banSection = (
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
  )

  const walletSection = (
    <section className="surface admin-section" aria-labelledby="admin-wallet-heading">
      <div className="admin-section-heading">
        <div>
          <h2 id="admin-wallet-heading">Ví &amp; giao dịch</h2>
          <p className="hint">Số dư và các giao dịch xu gần nhất của người dùng</p>
        </div>
        <Link to={'/admin/wallets?accountId=' + id}>Mở trang ví</Link>
      </div>
      <div className="admin-wallet-hero">
        <div className="admin-wallet-balance">
          <span>Số dư hiện tại</span>
          <strong>
            <Coins size={20} />
            {number(user.balance)} <small>xu</small>
          </strong>
          <small>{number(user.ownedSkins)} skin sở hữu</small>
        </div>
        <div className="admin-profile-actions">
          <Link className="btn primary" to={'/admin/wallets?accountId=' + id}>
            <Wallet size={15} />
            Mở ví &amp; quà tặng
          </Link>
        </div>
      </div>
      {wallet.isLoading ? (
        <Loading label="Đang tải giao dịch…" />
      ) : wallet.error ? (
        <ErrorState message={wallet.error.message} retry={() => void wallet.refetch()} />
      ) : wallet.data?.items.length ? (
        <>
          {wallet.data.items.map((tx) => (
            <div className="admin-transaction-row" key={tx.id}>
              <span className="admin-transaction-icon">
                {tx.kind === 'PURCHASE' ? (
                  <ShoppingBag size={14} />
                ) : tx.kind === 'SKIN_GIFT' ? (
                  <Gift size={14} />
                ) : (
                  <Coins size={14} />
                )}
              </span>
              <div className="admin-transaction-copy">
                <strong>{walletKindLabel(tx.kind)}</strong>
                <span>
                  {tx.reason ? tx.reason + ' · ' : ''}
                  {dateTime(tx.createdAt)} · Số dư sau: {number(tx.balanceAfter)}
                </span>
              </div>
              <span
                className={
                  'admin-transaction-amount ' + (tx.amount >= 0 ? 'admin-positive' : 'admin-negative')
                }
              >
                {tx.amount >= 0 ? '+' : '−'}
                {number(Math.abs(tx.amount))}
              </span>
            </div>
          ))}
          <Pagination
            page={wallet.data.page}
            pageSize={wallet.data.pageSize}
            total={wallet.data.total}
            onChange={(page) => setPage('walletPage', page)}
          />
        </>
      ) : (
        <p className="hint">Chưa có giao dịch nào.</p>
      )}
    </section>
  )

  return (
    <>
      <Link className="admin-back" to="/admin/users">
        <ArrowLeft size={15} />
        Người dùng
      </Link>
      <section className="surface admin-profile-hero" aria-labelledby="user-detail-name">
        <div className="admin-profile-hero-main">
          <div className="admin-profile-hero-avatar">
            <Avatar name={user.displayName} src={user.avatarUrl} online={user.online} />
          </div>
          <div className="admin-profile-id">
            <h1 id="user-detail-name">{user.displayName}</h1>
            <p className="admin-profile-handle">
              <span>@{user.username || 'khách'}</span>·<span className="mono" title={user.id}>{shortId(user.id)}</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Sao chép ID người dùng"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(user.id)
                    .then(() => toast('Đã sao chép ID người dùng.'))
                    .catch(() => toast('Không sao chép được, hãy chọn thủ công.', 'error'))
                }
              >
                <Copy size={13} />
              </button>
            </p>
            <div className="admin-profile-tags">
              <span className={'admin-role role-' + user.role.toLowerCase()}>
                {roleLabel(user.role)}
              </span>
              <span className={'admin-status ' + (banned ? 'danger' : user.online ? 'success' : '')}>
                <i aria-hidden="true" />
                {banned ? 'Đang khóa' : user.online ? 'Trực tuyến' : 'Ngoại tuyến'}
              </span>
              <span className="admin-status">Tham gia {new Date(user.createdAt).toLocaleDateString('vi-VN')}</span>
              <span className="admin-status">{user.isGuest ? 'Khách' : 'Đã đăng ký'}</span>
              {user.managedByEnv && <span className="admin-status">Cấu hình máy chủ</span>}
            </div>
          </div>
          <div className="admin-profile-actions">
            {showWallet && (
              <Link className="btn secondary" to={'/admin/wallets?accountId=' + id}>
                <Wallet size={15} />
                Mở ví &amp; quà tặng
              </Link>
            )}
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
        </div>
        <div className="admin-stat-strip">
          {stats.map((s) => (
            <div className="admin-stat-cell" key={s.label}>
              <span>
                <s.icon size={12} />
                {s.label}
              </span>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
      </section>
      <div className="admin-detail-tabs" role="tablist" aria-label="Chi tiết người dùng">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            className={tab === t.key ? 'admin-detail-tab active' : 'admin-detail-tab'}
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.count != null && t.count > 0 && <span className="admin-tab-count">{number(t.count)}</span>}
          </button>
        ))}
      </div>
      {tab === 'overview' && (
        <div className="admin-detail-overview">
          <div className="admin-detail-main">
            {ratingsSection}
            {matchesSection}
            {auditSection}
          </div>
          <aside className="admin-detail-side">
            {profileSection}
            {banSection}
          </aside>
        </div>
      )}
      {tab === 'matches' && matchesSection}
      {tab === 'audit' && auditSection}
      {tab === 'bans' && (
        <div className="admin-detail-overview">
          <div className="admin-detail-main">{banSection}</div>
          <aside className="admin-detail-side">{profileSection}</aside>
        </div>
      )}
      {tab === 'wallet' && showWallet && walletSection}
      <UserActionDialog
        user={user}
        mode={mode}
        onClose={() => setMode(null)}
        suggestedDays={query.data?.banHistory.some((b) => b.kind === 'BAN') ? query.data.suggestedBanDays : undefined}
      />
    </>
  )
}
