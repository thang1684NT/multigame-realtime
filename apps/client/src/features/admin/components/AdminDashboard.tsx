import { useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Users,
  Activity,
  DoorOpen,
  Swords,
  Flag,
  Coins,
  RefreshCw,
  ArrowUpRight,
  UserPlus,
  ShoppingBag,
  Ban,
  ChevronRight,
  TriangleAlert,
  TrendingDown,
  TrendingUp,
  type LucideIcon
} from 'lucide-react'
import type { AdminStats, AdminStatsSection } from '@multigame/contracts/admin'
import { auditActionLabel, gameLabel, statsSectionLabel } from '../labels'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Avatar } from '../../../components/common/Avatar'
import { AdminHeading, dateTime } from './AdminShared'
const number = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN'))
const deltaPct = (cur: number | null | undefined, prev: number | null | undefined) =>
  cur == null || !prev ? null : ((cur - prev) / prev) * 100
function SectionError({ section }: { section: AdminStatsSection }) {
  return (
    <p className="field-error" role="alert">
      Không tải được {statsSectionLabel(section)}. Bấm “Làm mới” để thử lại.
    </p>
  )
}
function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null
  const max = Math.max(1, ...values)
  const points = values.map((v, i) => `${2 + (i / (values.length - 1)) * 96},${26 - (v / max) * 20}`)
  return (
    <svg className="admin-sparkline" viewBox="0 0 100 32" role="img" aria-label={label} preserveAspectRatio="none">
      <path className="admin-spark-area" d={`M${points.join(' L')} L98 32 L2 32 Z`} />
      <path className="admin-spark-line" d={'M' + points.join(' L')} />
    </svg>
  )
}
const CHART_COLORS = ['#5cc8ff', '#ff705e', '#a78bfa']
export default function AdminDashboard() {
  const [params, setParams] = useSearchParams(),
    query = useApiQuery<AdminStats>('admin-stats', '/admin/stats?' + params),
    [hover, setHover] = useState<number | null>(null)
  const set = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      return p
    })
  const d = query.data
  const cards: {
    title: string
    value: number | null | undefined
    icon: LucideIcon
    note: string
    link: string
    color: string
    spark?: number[]
    sparkLabel?: string
    prev?: number | undefined
    alert?: boolean
  }[] = d
    ? [
        {
          title: 'Tài khoản đăng ký',
          value: d.totals.registered,
          icon: Users,
          note: `${number(d.totals.guests)} phiên khách`,
          link: '/admin/users?kind=registered',
          color: 'var(--cyan)',
          spark: d.series.map((r) => r.users),
          sparkLabel: 'Người dùng mới theo ngày'
        },
        {
          title: 'Đang trực tuyến',
          value: d.totals.online,
          icon: Activity,
          note: 'Tài khoản đang kết nối tới máy chủ',
          link: '/admin/users?status=online',
          color: 'var(--success)'
        },
        {
          title: 'Phòng hoạt động',
          value: d.totals.rooms,
          icon: DoorOpen,
          note: 'Phòng đang mở lúc này',
          link: '/admin/rooms',
          color: 'var(--lavender)'
        },
        {
          title: 'Trận hoàn tất',
          value: d.period?.finishedMatches,
          icon: Swords,
          note: `${number(d.period?.abortedMatches)} trận bị hủy trong kỳ`,
          link: '/admin/matches?status=FINISHED',
          color: 'var(--accent)',
          spark: d.series.map((r) => r.matches),
          sparkLabel: 'Trận hoàn tất theo ngày',
          prev: d.previous?.finishedMatches
        },
        {
          title: 'Người dùng mới',
          value: d.period?.newUsers,
          icon: UserPlus,
          note: `${number(d.previous?.newUsers)} ở kỳ trước`,
          link: '/admin/users?kind=registered',
          color: 'var(--cyan)',
          spark: d.series.map((r) => r.users),
          sparkLabel: 'Người dùng mới theo ngày',
          prev: d.previous?.newUsers
        },
        {
          title: 'Báo cáo chờ xử lý',
          value: d.totals.openReports,
          icon: Flag,
          note: `${number(d.totals.banned)} tài khoản đang khóa`,
          link: '/admin/reports?status=OPEN',
          color: 'var(--accent)',
          alert: (d.totals.openReports ?? 0) > 0
        },
        {
          title: 'Lượt mua skin',
          value: d.period?.purchases,
          icon: ShoppingBag,
          note: `${number(d.previous?.purchases)} ở kỳ trước`,
          link: '/admin/skins',
          color: 'var(--lavender)',
          spark: d.series.map((r) => r.purchases),
          sparkLabel: 'Lượt mua theo ngày',
          prev: d.previous?.purchases
        },
        {
          title: 'Xu đã sử dụng',
          value: d.period?.spentCoins,
          icon: Coins,
          note: 'Mua skin trong kỳ',
          link: '/admin/wallets?kind=PURCHASE',
          color: 'var(--warning)'
        }
      ]
    : []
  const max = Math.max(1, ...(d?.series.flatMap((r) => [r.users, r.matches, r.purchases]) ?? []))
  const failed = (section: AdminStatsSection) => Boolean(d?.errors?.[section])
  const openReports = d?.totals.openReports ?? 0
  const queue = d
    ? [
        {
          title: 'Báo cáo vi phạm',
          sub: 'Báo cáo đang chờ xử lý',
          count: d.totals.openReports,
          link: '/admin/reports?status=OPEN',
          icon: Flag,
          color: 'var(--accent)',
          hot: (d.totals.openReports ?? 0) > 3
        },
        {
          title: 'Tài khoản đang khóa',
          sub: 'Tài khoản trong thời hạn khóa',
          count: d.totals.banned,
          link: '/admin/users?status=banned',
          icon: Ban,
          color: 'var(--warning)',
          hot: false
        },
        {
          title: 'Phòng hoạt động',
          sub: 'Phòng đang mở lúc này',
          count: d.totals.rooms,
          link: '/admin/rooms',
          icon: DoorOpen,
          color: 'var(--cyan)',
          hot: false
        }
      ]
    : []
  const chartPoint = (i: number, v: number) => {
    const len = Math.max(1, (d?.series.length ?? 1) - 1)
    return [35 + (i / len) * 650, 167 - (v / max) * 152] as const
  }
  const areaPath = (key: 'users' | 'matches' | 'purchases') =>
    d
      ? 'M' +
        d.series.map((r, i) => chartPoint(i, r[key]).join(' ')).join(' L') +
        ` L${chartPoint(d.series.length - 1, 0).join(' ')} L35 167 Z`
      : ''
  const hoverRow = hover != null && d ? d.series[hover] : null
  const hoverLeft =
    hover != null && d ? ((35 + (hover / Math.max(1, d.series.length - 1)) * 650) / 700) * 100 : 0
  return (
    <>
      <AdminHeading
        title="Tổng quan hệ thống"
        description="Theo dõi hoạt động, người chơi và tình trạng vận hành."
        action={
          <Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw size={15} />
            Làm mới
          </Button>
        }
      />
      <div className="admin-toolbar admin-date-toolbar">
        <div className="admin-range-tabs">
          {[
            ['today', 'Hôm nay'],
            ['7d', '7 ngày'],
            ['30d', '30 ngày'],
            ['custom', 'Tùy chọn']
          ].map(([v, label]) => (
            <button
              className={(params.get('range') || '7d') === v ? 'active' : ''}
              key={v}
              onClick={() => {
                if (v === 'custom')
                  setParams((p) => {
                    p.set('range', v)
                    const today = new Date().toLocaleDateString('en-CA', {
                      timeZone: 'Asia/Bangkok'
                    })
                    p.set('from', today)
                    p.set('to', today)
                    return p
                  })
                else set('range', v)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {params.get('range') === 'custom' && (
          <>
            <input
              aria-label="Từ ngày"
              type="date"
              value={params.get('from') || ''}
              onChange={(e) => set('from', e.target.value)}
            />
            <input
              aria-label="Đến ngày"
              type="date"
              value={params.get('to') || ''}
              onChange={(e) => set('to', e.target.value)}
            />
          </>
        )}
        <select
          aria-label="Lọc trò chơi"
          value={params.get('game') || ''}
          onChange={(e) => set('game', e.target.value)}
        >
          <option value="">Tất cả trò chơi</option>
          <option value="CHESS">Cờ vua</option>
          <option value="CARO">Caro</option>
          <option value="PICTIONARY">Vẽ đoán chữ</option>
          <option value="XIANGQI">Cờ tướng</option>
        </select>
        <select
          aria-label="Lọc chế độ"
          value={params.get('mode') || ''}
          onChange={(e) => set('mode', e.target.value)}
        >
          <option value="">Tất cả chế độ</option>
          <option value="CASUAL">Giải trí</option>
          <option value="RANKED">Xếp hạng</option>
        </select>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        d && (
          <>
            {failed('counters') && <SectionError section="counters" />}
            {failed('period') && <SectionError section="period" />}
            {!!openReports && (
              <div className="admin-alert-strip" role="status">
                <TriangleAlert size={16} />
                <span>
                  <strong>{number(openReports)} báo cáo vi phạm</strong> đang chờ xử lý — ưu tiên xử lý
                  trong hàng đợi.
                </span>
                <Link to="/admin/reports?status=OPEN">
                  Mở hàng đợi <ArrowUpRight size={14} />
                </Link>
              </div>
            )}
            <div className="admin-kpi-grid">
              {cards.map((c) => {
                const delta = deltaPct(c.value, c.prev)
                return (
                  <Link
                    className={c.alert ? 'admin-kpi is-alert' : 'admin-kpi'}
                    style={{ '--kpi': c.color } as CSSProperties}
                    to={c.link}
                    key={c.title}
                  >
                    <div className="admin-kpi-top">
                      <span>{c.title}</span>
                      <span className="admin-kpi-icon">
                        <c.icon size={16} />
                      </span>
                    </div>
                    <strong>{number(c.value)}</strong>
                    <div className="admin-kpi-foot">
                      {delta != null ? (
                        <span className={delta >= 0 ? 'admin-kpi-delta' : 'admin-kpi-delta is-down'}>
                          {delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                          {Math.abs(delta).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
                        </span>
                      ) : (
                        <small className="admin-kpi-note">{c.note}</small>
                      )}
                      {c.spark && <Sparkline values={c.spark} label={c.sparkLabel ?? c.title} />}
                    </div>
                  </Link>
                )
              })}
            </div>
            {failed('activity') ? (
              <SectionError section="activity" />
            ) : (
              <div className="admin-activity-strip">
                {(
                  [
                    ['Người chơi hôm nay', 'Có tham gia ván đấu trong 24 giờ qua', d.activity?.dau],
                    ['Người chơi 7 ngày qua', 'Có tham gia ván đấu trong 7 ngày gần nhất', d.activity?.wau],
                    ['Người chơi 30 ngày qua', 'Có tham gia ván đấu trong 30 ngày gần nhất', d.activity?.mau]
                  ] as const
                ).map(([key, label, value]) => (
                  <div className="surface admin-activity-cell" key={key}>
                    <span>
                      {key} <small>{label}</small>
                    </span>
                    <strong>{number(value)}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="admin-dashboard-grid">
              <section className="surface admin-section admin-chart" aria-labelledby="admin-activity-heading">
                <div className="admin-section-heading">
                  <div>
                    <h2 id="admin-activity-heading">Hoạt động trong kỳ</h2>
                    <p>
                      {d.from} — {d.to} · Asia/Bangkok
                    </p>
                  </div>
                  <span className="admin-live-dot">Dữ liệu thực</span>
                </div>
                {failed('series') && <SectionError section="series" />}
                <div className="admin-chart-legend">
                  <span style={{ color: CHART_COLORS[0] }}>● Người dùng mới</span>
                  <span style={{ color: CHART_COLORS[1] }}>● Trận hoàn tất</span>
                  <span style={{ color: CHART_COLORS[2] }}>● Lượt mua</span>
                </div>
                <div className="admin-chart-wrap" onMouseLeave={() => setHover(null)}>
                  <svg viewBox="0 0 700 190" role="img" aria-label="Biểu đồ hoạt động theo ngày">
                    <defs>
                      <linearGradient id="admin-area-users" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_COLORS[0]} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={CHART_COLORS[0]} stopOpacity="0" />
                      </linearGradient>
                      <linearGradient id="admin-area-matches" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_COLORS[1]} stopOpacity="0.14" />
                        <stop offset="100%" stopColor={CHART_COLORS[1]} stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[0, 1, 2, 3, 4].map((i) => (
                      <g key={i}>
                        <line x1="35" x2="685" y1={15 + i * 38} y2={15 + i * 38} stroke="currentColor" opacity=".1" />
                        <text x="5" y={19 + i * 38} fontSize="10" fill="currentColor" opacity=".55">
                          {Math.round(max * (1 - i / 4))}
                        </text>
                      </g>
                    ))}
                    <path d={areaPath('users')} fill="url(#admin-area-users)" />
                    <path d={areaPath('matches')} fill="url(#admin-area-matches)" />
                    {(['users', 'matches', 'purchases'] as const).map((key, j) => (
                      <polyline
                        key={key}
                        points={d.series.map((r, i) => chartPoint(i, r[key]).join(',')).join(' ')}
                        fill="none"
                        stroke={CHART_COLORS[j]}
                        strokeWidth="2.5"
                      />
                    ))}
                    {hover != null && d.series[hover] && (
                      <circle
                        cx={chartPoint(hover, d.series[hover].matches)[0]}
                        cy={chartPoint(hover, d.series[hover].matches)[1]}
                        r="5"
                        fill="#141b2d"
                        stroke={CHART_COLORS[1]}
                        strokeWidth="2"
                        pointerEvents="none"
                      />
                    )}
                    {d.series.map((r, i) => (
                      <rect
                        key={r.date}
                        x={35 + (i / Math.max(1, d.series.length - 1)) * 650 - 325 / Math.max(1, d.series.length - 1)}
                        y="0"
                        width={650 / Math.max(1, d.series.length - 1)}
                        height="190"
                        fill="transparent"
                        onMouseEnter={() => setHover(i)}
                      >
                        <title>
                          {r.date}: {r.users} người mới, {r.matches} trận, {r.purchases} lượt mua
                        </title>
                      </rect>
                    ))}
                  </svg>
                  {hoverRow && (
                    <div className="admin-chart-tooltip" style={{ left: `${hoverLeft}%` }} aria-hidden="true">
                      <small>{hoverRow.date}</small>
                      <strong>{number(hoverRow.users)} người mới</strong>
                      <span>
                        Trận hoàn tất <b>{number(hoverRow.matches)}</b>
                      </span>
                      <span>
                        Lượt mua <b>{number(hoverRow.purchases)}</b>
                      </span>
                    </div>
                  )}
                </div>
                <div className="admin-chart-axis">
                  <span>{d.series[0]?.date}</span>
                  <span>{d.series.at(-1)?.date}</span>
                </div>
              </section>
              <section className="surface admin-section admin-queue-card" aria-labelledby="admin-queue-heading">
                  <div className="admin-section-heading">
                    <div>
                      <h2 id="admin-queue-heading">Cần xử lý</h2>
                      <p className="hint">Ưu tiên theo mức độ ảnh hưởng vận hành</p>
                    </div>
                    <Link to="/admin/reports?status=OPEN">
                      Hàng đợi <ArrowUpRight size={14} />
                    </Link>
                  </div>
                  <div className="admin-queue-list">
                    {queue.map((q) => (
                      <Link
                        className="admin-queue-item"
                        style={{ '--q': q.color } as CSSProperties}
                        to={q.link}
                        key={q.title}
                      >
                        <span className="admin-queue-icon">
                          <q.icon size={16} />
                        </span>
                        <span className="admin-queue-copy">
                          <strong>{q.title}</strong>
                          <small>{q.sub}</small>
                        </span>
                        <span className={q.hot ? 'admin-queue-count hot' : 'admin-queue-count'}>
                          {number(q.count)}
                        </span>
                        <ChevronRight size={14} />
                      </Link>
                    ))}
                  </div>
              </section>
            </div>
            <div className="admin-dashboard-grid admin-dashboard-grid-3">
              <section className="surface admin-section">
                  <h2>Trận đấu theo trò chơi</h2>
                  <p className="hint">Chỉ tính trận hoàn tất trong kỳ</p>
                  {['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI'].map((game, gi) => {
                    const n = d.games.find((g) => g.game === game)?.count ?? 0,
                      total = d.period?.finishedMatches ?? 0
                    return (
                      <div className="admin-game-bar" key={game}>
                        <div>
                          <span>{gameLabel(game)}</span>
                          <strong>{number(n)}</strong>
                        </div>
                        <i>
                          <b
                            style={{
                              width: `${total ? (n / total) * 100 : 0}%`,
                              background: ['#ff705e', '#5cc8ff', '#a78bfa', '#fbbf24'][gi]
                            }}
                          />
                        </i>
                      </div>
                    )
                  })}
              </section>
              <section className="surface admin-section">
                <div className="admin-section-heading">
                  <h2>Người dùng mới nhất</h2>
                  <Link to="/admin/users">
                    Tất cả
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
                {failed('recentUsers') && <SectionError section="recentUsers" />}
                {!failed('recentUsers') && !d.recentUsers.length && (
                  <p className="hint">Chưa có tài khoản đăng ký.</p>
                )}
                {d.recentUsers.map((u) => (
                  <Link className="admin-recent-user" to={'/admin/users/' + u.id} key={u.id}>
                    <Avatar name={u.displayName} src={u.avatarUrl} />
                    <span>
                      <strong>{u.displayName}</strong>
                      <small>@{u.username}</small>
                    </span>
                    <time>{new Date(u.createdAt).toLocaleDateString('vi-VN')}</time>
                  </Link>
                ))}
              </section>
              <section className="surface admin-section">
                <div className="admin-section-heading">
                  <h2>Nhật ký gần đây</h2>
                  <Link to="/admin/audit">
                    Xem nhật ký
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
                {failed('recentAudit') ? (
                  <SectionError section="recentAudit" />
                ) : d.recentAudit.length ? (
                  d.recentAudit.map((a) => (
                    <div className="admin-audit-row" key={a.id}>
                      <i />
                      <div>
                        <strong>{a.actorName}</strong>
                        <span>{auditActionLabel(a.action)}</span>
                        <small>{dateTime(a.createdAt)}</small>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="hint">Chưa có hoạt động quản trị.</p>
                )}
              </section>
            </div>
            <p className="admin-updated">
              Cập nhật {dateTime(d.updatedAt)} · Số liệu trực tuyến phản ánh tiến trình máy chủ hiện
              tại.
            </p>
          </>
        )
      )}
    </>
  )
}
