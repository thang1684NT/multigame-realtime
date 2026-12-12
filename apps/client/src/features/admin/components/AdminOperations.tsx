import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { RefreshCw, ArrowLeft, Search } from 'lucide-react'
import type { AdminPage } from '@multigame/contracts/admin'
import type { Match } from '../../game/types'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import ReplayBoard from '../../game/components/ReplayBoard'
import { AdminHeading, Pagination, dateTime } from './AdminShared'
type Room = {
  code: string
  name: string
  game: string
  mode: string
  status: string
  createdAt: string
  host: string
  matchId?: string
  players: { accountId?: string; nickname: string; connected: boolean; isBot: boolean }[]
  spectators: number
}
type Report = {
  id: string
  reporterName: string
  targetId: string | null
  targetName: string | null
  roomCode: string | null
  messageId: string | null
  reason: string
  status: string
  resolution: string | null
  reviewerId: string | null
  createdAt: string
}
const gameLabel = (g: string) =>
  ({ CHESS: 'Cờ vua', CARO: 'Caro', PICTIONARY: 'Vẽ đoán chữ', XIANGQI: 'Cờ tướng' })[g] ?? g
function useFilters() {
  const [params, setParams] = useSearchParams()
  return {
    params,
    page: Number(params.get('page') || 1),
    set: (k: string, v: string) =>
      setParams(
        (p) => {
          if (v) p.set(k, v)
          else p.delete(k)
          if (k !== 'page') p.delete('page')
          return p
        },
        { replace: true }
      )
  }
}
function GameFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="Trò chơi" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Tất cả trò chơi</option>
      {['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI'].map((g) => (
        <option key={g} value={g}>
          {gameLabel(g)}
        </option>
      ))}
    </select>
  )
}
export function AdminRooms() {
  const f = useFilters(),
    query = useApiQuery<AdminPage<Room> & { available: boolean; updatedAt: string }>(
      'admin-rooms',
      '/admin/rooms?' + new URLSearchParams({ ...Object.fromEntries(f.params), pageSize: '20' }),
      true,
      15000
    ),
    [room, setRoom] = useState<Room | null>(null)
  return (
    <>
      <AdminHeading
        title="Phòng đang hoạt động"
        description="Theo dõi phòng, người chơi và kết nối hiện tại."
        action={
          <Button variant="secondary" busy={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw size={15} />
            Làm mới
          </Button>
        }
      />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm phòng"
            placeholder="Mã hoặc tên phòng…"
            value={f.params.get('q') || ''}
            onChange={(e) => f.set('q', e.target.value)}
          />
        </label>
        <GameFilter value={f.params.get('game') || ''} onChange={(v) => f.set('game', v)} />
      </div>
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} />
        ) : !query.data?.available ? (
          <EmptyState title="Nguồn phòng trực tuyến chưa khả dụng" />
        ) : !query.data.items.length ? (
          <EmptyState title="Chưa có phòng phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Phòng</th>
                  <th>Trò chơi</th>
                  <th>Chế độ</th>
                  <th>Trạng thái</th>
                  <th>Người chơi</th>
                  <th>Chủ phòng</th>
                  <th>Tạo lúc</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((r) => (
                  <tr key={r.code}>
                    <td>
                      <button className="text-link" onClick={() => setRoom(r)}>
                        {r.name}
                      </button>
                      <small className="admin-cell-sub">#{r.code}</small>
                    </td>
                    <td>{gameLabel(r.game)}</td>
                    <td>{r.mode === 'RANKED' ? 'Xếp hạng' : 'Giải trí'}</td>
                    <td>
                      <span className="admin-status">
                        {r.status === 'PLAYING' ? 'Đang chơi' : 'Đang chờ'}
                      </span>
                    </td>
                    <td>
                      {r.players.length} · {r.spectators} khán giả
                    </td>
                    <td>{r.host}</td>
                    <td className="muted">{dateTime(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={f.page}
          pageSize={20}
          total={query.data?.total ?? 0}
          onChange={(n) => f.set('page', String(n))}
        />
      </section>
      <p className="admin-updated">
        Cập nhật {query.data ? dateTime(query.data.updatedAt) : '—'} · Tự làm mới mỗi 15 giây
      </p>
      <Modal
        open={Boolean(room)}
        onClose={() => setRoom(null)}
        title={room?.name ?? 'Phòng'}
        description={'Mã phòng: ' + room?.code}
      >
        {room && (
          <>
            <h3>Người chơi</h3>
            {room.players.map((p, i) => (
              <div className="admin-list-row" key={p.accountId || i}>
                {p.accountId ? (
                  <Link to={'/admin/users/' + p.accountId}>{p.nickname}</Link>
                ) : (
                  <strong>{p.nickname}</strong>
                )}
                <span>{p.isBot ? 'Bot' : p.connected ? 'Trực tuyến' : 'Mất kết nối'}</span>
              </div>
            ))}
            {room.matchId && (
              <Link className="admin-inline-link" to={'/admin/matches/' + room.matchId}>
                Xem trận liên quan
              </Link>
            )}
            <p className="hint">
              Thông tin mật khẩu và đáp án đang kín không được đưa vào màn quản trị.
            </p>
          </>
        )}
      </Modal>
    </>
  )
}
export function AdminMatches() {
  const f = useFilters(),
    query = useApiQuery<AdminPage<Match>>(
      'admin-matches',
      '/admin/matches?' + new URLSearchParams({ ...Object.fromEntries(f.params), pageSize: '20' })
    )
  return (
    <>
      <AdminHeading title="Trận đấu" description="Tra cứu lịch sử, kết quả và bản ghi phát lại." />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm trận đấu"
            placeholder="Mã phòng, mã trận hoặc tên người chơi…"
            value={f.params.get('q') || ''}
            onChange={(e) => f.set('q', e.target.value)}
          />
        </label>
        <GameFilter value={f.params.get('game') || ''} onChange={(v) => f.set('game', v)} />
        <select
          aria-label="Trạng thái trận"
          value={f.params.get('status') || ''}
          onChange={(e) => f.set('status', e.target.value)}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="IN_GAME">Đang diễn ra</option>
          <option value="FINISHED">Hoàn tất</option>
          <option value="ABORTED">Đã hủy</option>
        </select>
        <select
          aria-label="Chế độ"
          value={f.params.get('mode') || ''}
          onChange={(e) => f.set('mode', e.target.value)}
        >
          <option value="">Mọi chế độ</option>
          <option value="CASUAL">Giải trí</option>
          <option value="RANKED">Xếp hạng</option>
        </select>
      </div>
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} />
        ) : !query.data?.items.length ? (
          <EmptyState title="Chưa có trận phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Trận / Phòng</th>
                  <th>Trò chơi</th>
                  <th>Người tham gia</th>
                  <th>Chế độ</th>
                  <th>Trạng thái</th>
                  <th>Bắt đầu</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <Link className="admin-inline-link" to={'/admin/matches/' + m.id}>
                        #{m.roomCode}
                      </Link>
                      <small className="admin-cell-sub">{m.id}</small>
                    </td>
                    <td>{gameLabel(m.game)}</td>
                    <td>{m.participants.map((p) => p.nickname).join(' · ')}</td>
                    <td>{m.mode === 'RANKED' ? 'Xếp hạng' : 'Giải trí'}</td>
                    <td>
                      <span className="admin-status">
                        {m.status === 'FINISHED'
                          ? 'Hoàn tất'
                          : m.status === 'ABORTED'
                            ? 'Đã hủy'
                            : 'Đang chơi'}
                      </span>
                    </td>
                    <td className="muted">{dateTime(m.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={f.page}
          pageSize={20}
          total={query.data?.total ?? 0}
          onChange={(n) => f.set('page', String(n))}
        />
      </section>
    </>
  )
}
export function AdminMatchDetail() {
  const { id } = useParams(),
    query = useApiQuery<
      Match & { ratings: { accountId: string; before: number; after: number; formula: string }[] }
    >('admin-match', '/admin/matches/' + id),
    [step, setStep] = useState(0),
    m = query.data
  return (
    <>
      <Link className="admin-back" to="/admin/matches">
        <ArrowLeft size={15} />
        Trận đấu
      </Link>
      <AdminHeading
        title={m ? gameLabel(m.game) + ' · #' + m.roomCode : 'Chi tiết trận'}
        description={id ?? ''}
      />
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState message={query.error.message} />
      ) : (
        m && (
          <div className="admin-detail-sections">
            <section className="surface admin-section">
              <div className="admin-section-heading">
                <h2>Thông tin trận</h2>
                <span className="admin-status">{m.status}</span>
              </div>
              <dl>
                <dt>Người chơi</dt>
                <dd>{m.participants.map((p) => p.nickname).join(' · ')}</dd>
                <dt>Bắt đầu / Kết thúc</dt>
                <dd>
                  {dateTime(m.startedAt)} — {dateTime(m.endedAt)}
                </dd>
                <dt>Kết quả</dt>
                <dd>
                  <pre>{JSON.stringify(m.result, null, 2)}</pre>
                </dd>
              </dl>
              {m.ratings.map((r) => (
                <p className="hint" key={r.accountId}>
                  Elo: {r.before} → {r.after} · {r.formula}
                </p>
              ))}
            </section>
            <section className="surface admin-section">
              <h2>Phát lại trận đấu</h2>
              {m.status === 'IN_GAME' ? (
                <p className="hint">Bản ghi chỉ được xem khi trận đã kết thúc.</p>
              ) : m.finalState && m.actions?.length ? (
                <>
                  <div className="admin-replay">
                    <ReplayBoard
                      game={m.game}
                      state={m.finalState}
                      actions={m.actions}
                      step={step}
                      participants={m.participants}
                    />
                  </div>
                  <label className="admin-replay-slider">
                    Nước {step}/{m.actions.length}
                    <input
                      type="range"
                      min={0}
                      max={m.actions.length}
                      value={step}
                      onChange={(e) => setStep(Number(e.target.value))}
                    />
                  </label>
                </>
              ) : (
                <p className="hint">Trận này chưa có đủ dữ liệu phát lại.</p>
              )}
            </section>
          </div>
        )
      )}
    </>
  )
}
export function AdminReports() {
  const f = useFilters(),
    query = useApiQuery<AdminPage<Report>>(
      'admin-reports',
      '/admin/reports?' + new URLSearchParams({ ...Object.fromEntries(f.params), pageSize: '20' })
    ),
    [selected, setSelected] = useState<Report | null>(null),
    action = useAction(),
    dialog = useDialog()
  return (
    <>
      <AdminHeading
        title="Báo cáo vi phạm"
        description="Xem xét ngữ cảnh, xử lý phản ánh và ghi nhận kết quả."
      />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm báo cáo"
            placeholder="Nội dung hoặc mã phòng…"
            value={f.params.get('q') || ''}
            onChange={(e) => f.set('q', e.target.value)}
          />
        </label>
        <select
          aria-label="Trạng thái báo cáo"
          value={f.params.get('status') || ''}
          onChange={(e) => f.set('status', e.target.value)}
        >
          <option value="">Mọi trạng thái</option>
          {[
            ['OPEN', 'Chờ xử lý'],
            ['REVIEWED', 'Đang xem xét'],
            ['ACTIONED', 'Đã xử lý'],
            ['DISMISSED', 'Đã bỏ qua']
          ].map(([v, l]) => (
            <option value={v} key={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} />
        ) : !query.data?.items.length ? (
          <EmptyState title="Không có báo cáo phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Nội dung</th>
                  <th>Người gửi</th>
                  <th>Đối tượng</th>
                  <th>Trạng thái</th>
                  <th>Thời gian</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="admin-wrap">{r.reason.slice(0, 150)}</td>
                    <td>{r.reporterName}</td>
                    <td>{r.targetName || r.roomCode || '—'}</td>
                    <td>
                      <span className="admin-status">{r.status}</span>
                    </td>
                    <td className="muted">{dateTime(r.createdAt)}</td>
                    <td>
                      <button className="text-link" onClick={() => setSelected(r)}>
                        Xem / xử lý
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={f.page}
          pageSize={20}
          total={query.data?.total ?? 0}
          onChange={(n) => f.set('page', String(n))}
        />
      </section>
      <Modal
        open={Boolean(selected)}
        wide
        onClose={() => !action.busy && setSelected(null)}
        title="Xử lý báo cáo"
        description={selected ? dateTime(selected.createdAt) + ' · ' + selected.status : ''}
      >
        {selected && (
          <form
            className="admin-form"
            onSubmit={(e) => {
              e.preventDefault()
              const d = Object.fromEntries(new FormData(e.currentTarget))
              void action.run(async () => {
                await platformApi(
                  '/admin/reports/' + selected.id,
                  { ...d, expectedStatus: selected.status },
                  'PATCH'
                )
                await query.refetch()
                setSelected(null)
                toast('Đã cập nhật báo cáo.')
              })
            }}
          >
            <p>{selected.reason}</p>
            <p className="hint">Người gửi: {selected.reporterName}</p>
            <div className="admin-inline-actions">
              {selected.targetId && (
                <Link className="btn secondary" to={'/admin/users/' + selected.targetId}>
                  Mở hồ sơ đối tượng
                </Link>
              )}
              {selected.messageId && (
                <Button
                  type="button"
                  variant="secondary"
                  busy={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      if (await dialog.confirm('Ẩn tin nhắn trong báo cáo này?')) {
                        await platformApi('/admin/messages/' + selected.messageId + '/hide', {})
                        toast('Đã ẩn tin nhắn.')
                      }
                    })
                  }
                >
                  Ẩn tin nhắn liên quan
                </Button>
              )}
            </div>
            {selected.status === 'OPEN' || selected.status === 'REVIEWED' ? (
              <>
                <label>
                  Trạng thái mới
                  <select
                    name="status"
                    defaultValue={selected.status === 'OPEN' ? 'REVIEWED' : 'ACTIONED'}
                  >
                    {selected.status === 'OPEN' && <option value="REVIEWED">Đang xem xét</option>}
                    <option value="ACTIONED">Đã xử lý</option>
                    <option value="DISMISSED">Bỏ qua</option>
                  </select>
                </label>
                <label>
                  Ghi chú xử lý
                  <textarea name="resolution" required minLength={3} maxLength={500} rows={3} />
                </label>
                <Button busy={action.busy}>Lưu kết quả xử lý</Button>
              </>
            ) : (
              <p className="admin-info">Báo cáo đã đóng. Ghi chú: {selected.resolution || '—'}</p>
            )}
            {action.error && (
              <p role="alert" className="field-error">
                {action.error}
              </p>
            )}
          </form>
        )}
      </Modal>
    </>
  )
}
