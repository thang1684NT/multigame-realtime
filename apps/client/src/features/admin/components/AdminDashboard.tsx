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
  ShoppingBag
} from 'lucide-react'
import type { AdminStats, AdminStatsSection } from '@multigame/contracts/admin'
import { auditActionLabel, gameLabel, statsSectionLabel } from '../labels'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Avatar } from '../../../components/common/Avatar'
import { AdminHeading, dateTime } from './AdminShared'
const number = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN'))
function SectionError({ section }: { section: AdminStatsSection }) {
  return (
    <p className="field-error" role="alert">
      Không tải được {statsSectionLabel(section)}. Bấm “Làm mới” để thử lại.
    </p>
  )
}
export default function AdminDashboard() {
  const [params, setParams] = useSearchParams(),
    query = useApiQuery<AdminStats>('admin-stats', '/admin/stats?' + params)
  const set = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      return p
    })
  const d = query.data
  const cards = d
    ? [
        {
          title: 'Tài khoản đăng ký',
          value: d.totals.registered,
          icon: Users,
          note: `${number(d.totals.guests)} phiên khách`,
          link: '/admin/users?kind=registered'
        },
        {
          title: 'Đang trực tuyến',
          value: d.totals.online,
          icon: Activity,
          note: 'Tài khoản có kết nối',
          link: '/admin/users?status=online'
        },
        {
          title: 'Phòng hoạt động',
          value: d.totals.rooms,
          icon: DoorOpen,
          note: 'Dữ liệu thời gian thực',
          link: '/admin/rooms'
        },
        {
          title: 'Trận hoàn tất',
          value: d.period?.finishedMatches,
          icon: Swords,
          note: `${number(d.period?.abortedMatches)} trận bị hủy trong kỳ`,
          link: '/admin/matches?status=FINISHED'
        },
        {
          title: 'Người dùng mới',
          value: d.period?.newUsers,
          icon: UserPlus,
          note: `${number(d.previous?.newUsers)} ở kỳ trước`,
          link: '/admin/users?kind=registered'
        },
        {
          title: 'Báo cáo chờ xử lý',
          value: d.totals.openReports,
          icon: Flag,
          note: `${number(d.totals.banned)} tài khoản đang khóa`,
          link: '/admin/reports?status=OPEN'
        },
        {
          title: 'Lượt mua skin',
          value: d.period?.purchases,
          icon: ShoppingBag,
          note: `${number(d.previous?.purchases)} ở kỳ trước`,
          link: '/admin/skins'
        },
        {
          title: 'Xu đã sử dụng',
          value: d.period?.spentCoins,
          icon: Coins,
          note: 'Mua skin trong kỳ',
          link: '/admin/wallets?kind=PURCHASE'
        }
      ]
    : []
  const max = Math.max(1, ...(d?.series.flatMap((r) => [r.users, r.matches, r.purchases]) ?? []))
  const failed = (section: AdminStatsSection) => Boolean(d?.errors?.[section])
  return (
    <>
      <AdminHeading
        title="Tổng quan hệ thống"
        description="Theo dõi hoạt động, người chơi và tình trạng vận hành."
        action={
          <Button variant="secondary" busy={query.isFetching} onClick={() => void query.refetch()}>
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
            <div className="admin-kpi-grid">
              {cards.map((c) => (
                <Link className="admin-kpi" to={c.link} key={c.title}>
                  <div>
                    <span>{c.title}</span>
                    <c.icon size={18} />
                  </div>
                  <strong>{number(c.value)}</strong>
                  <small>{c.note}</small>
                </Link>
              ))}
            </div>
            <section className="surface admin-section" aria-labelledby="admin-activity-heading">
              <div className="admin-section-heading">
                <div>
                  <h2 id="admin-activity-heading">Người chơi hoạt động</h2>
                  <p>Tài khoản đã đăng ký có tham gia ván đấu trong 1 / 7 / 30 ngày gần nhất (tính đến hiện tại).</p>
                </div>
              </div>
              {failed('activity') ? (
                <SectionError section="activity" />
              ) : (
                <dl className="admin-activity">
                  {(
                    [
                      ['DAU', 'Trong 24 giờ', d.activity?.dau],
                      ['WAU', 'Trong 7 ngày', d.activity?.wau],
                      ['MAU', 'Trong 30 ngày', d.activity?.mau]
                    ] as const
                  ).map(([key, label, value]) => (
                    <div key={key}>
                      <dt>
                        {key} <small>{label}</small>
                      </dt>
                      <dd>{number(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
            <div className="admin-dashboard-grid">
              <section className="surface admin-section admin-chart">
                <div className="admin-section-heading">
                  <div>
                    <h2>Hoạt động trong kỳ</h2>
                    <p>
                      {d.from} — {d.to} · Asia/Bangkok
                    </p>
                  </div>
                  <span className="admin-live-dot">Dữ liệu thực</span>
                </div>
                {failed('series') && <SectionError section="series" />}
                <div className="admin-chart-legend">
                  <span>● Người dùng mới</span>
                  <span>● Trận hoàn tất</span>
                  <span>● Lượt mua</span>
                </div>
                <svg viewBox="0 0 700 190" role="img" aria-label="Biểu đồ hoạt động theo ngày">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <g key={i}>
                      <line
                        x1="35"
                        x2="685"
                        y1={15 + i * 38}
                        y2={15 + i * 38}
                        stroke="currentColor"
                        opacity=".1"
                      />
                      <text x="5" y={19 + i * 38} fontSize="10" fill="currentColor" opacity=".55">
                        {Math.round(max * (1 - i / 4))}
                      </text>
                    </g>
                  ))}
                  {(['users', 'matches', 'purchases'] as const).map((key, j) => (
                    <polyline
                      key={key}
                      points={d.series
                        .map(
                          (r, i) =>
                            `${35 + (i / Math.max(1, d.series.length - 1)) * 650},${167 - (r[key] / max) * 152}`
                        )
                        .join(' ')}
                      fill="none"
                      stroke={['#4f81ed', '#17b498', '#d99b41'][j]}
                      strokeWidth="2.5"
                    />
                  ))}
                  {d.series.map((r, i) => (
                    <circle
                      key={r.date}
                      cx={35 + (i / Math.max(1, d.series.length - 1)) * 650}
                      cy={167 - (r.matches / max) * 152}
                      r="6"
                      fill="transparent"
                    >
                      <title>
                        {r.date}: {r.users} người mới, {r.matches} trận, {r.purchases} lượt mua
                      </title>
                    </circle>
                  ))}
                </svg>
                <div className="admin-chart-axis">
                  <span>{d.series[0]?.date}</span>
                  <span>{d.series.at(-1)?.date}</span>
                </div>
              </section>
              <section className="surface admin-section">
                <h2>Trận đấu theo trò chơi</h2>
                <p className="hint">Chỉ tính trận hoàn tất trong kỳ</p>
                {['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI'].map((game) => {
                  const n = d.games.find((g) => g.game === game)?.count ?? 0,
                    total = d.period?.finishedMatches ?? 0
                  return (
                    <div className="admin-game-bar" key={game}>
                      <div>
                        <span>{gameLabel(game)}</span>
                        <strong>{number(n)}</strong>
                      </div>
                      <i>
                        <b style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
                      </i>
                    </div>
                  )
                })}
              </section>
            </div>
            <div className="admin-dashboard-grid">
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
                    <div className="admin-activity" key={a.id}>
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
