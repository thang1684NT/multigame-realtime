import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { RefreshCw, ArrowLeft, Search } from 'lucide-react'
import type { AdminPage } from '@multigame/contracts/admin'
import type { Match } from '../../game/types'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { useAppStore } from '../../../stores/app.store'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import ReplayBoard from '../../game/components/ReplayBoard'
import { AdminHeading, Pagination, dateTime, shortId } from './AdminShared'
import {
  gameLabel,
  matchReasonLabel,
  matchStatusLabel,
  modeLabel,
  reportStatusLabel,
  roomStatusLabel
} from '../labels'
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
  remote?: boolean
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
  message: { text: string; nickname: string; sentAt: string; hidden: boolean } | null
}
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
    [room, setRoom] = useState<Room | null>(null),
    [command, setCommand] = useState<{ type: 'kick' | 'close'; accountId?: string; nickname?: string } | null>(
      null
    ),
    action = useAction(),
    isAdmin = useAppStore((s) => s.account?.role === 'ADMIN'),
    selfId = useAppStore((s) => s.account?.id)
  const closeRoomModal = () => {
    if (action.busy) return
    setRoom(null)
    setCommand(null)
  }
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
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : !query.data?.available ? (
          <EmptyState title="Nguồn phòng trực tuyến chưa khả dụng" />
        ) : !query.data.items.length ? (
          <EmptyState title="Chưa có phòng phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table admin-rooms-table">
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
                      <small className="admin-cell-sub">
                        #{r.code}
                        {r.remote && ' · tiến trình máy chủ khác'}
                      </small>
                    </td>
                    <td>{gameLabel(r.game)}</td>
                    <td>{modeLabel(r.mode)}</td>
                    <td>
                      <span className="admin-status">{roomStatusLabel(r.status)}</span>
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
        onClose={closeRoomModal}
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
                {!p.isBot && p.accountId && p.accountId !== selfId && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setCommand({ type: 'kick', accountId: p.accountId, nickname: p.nickname })}
                  >
                    Mời ra khỏi phòng
                  </button>
                )}
              </div>
            ))}
            <div className="admin-inline-actions">
              <Link className="btn secondary" to={'/admin/chat?roomCode=' + room.code}>
                Xem log chat
              </Link>
              {isAdmin && (
                <Button type="button" variant="danger" onClick={() => setCommand({ type: 'close' })}>
                  Đóng phòng…
                </Button>
              )}
            </div>
            {command && (
              <form
                className="admin-form surface admin-section"
                aria-label={command.type === 'close' ? 'Đóng phòng' : 'Mời người chơi ra khỏi phòng'}
                onSubmit={(e) => {
                  e.preventDefault()
                  const reason = String(new FormData(e.currentTarget).get('reason'))
                  void action.run(async () => {
                    await platformApi(
                      '/admin/rooms/' + room.code + '/' + command.type,
                      command.type === 'kick' ? { accountId: command.accountId, reason } : { reason }
                    )
                    toast(command.type === 'kick' ? 'Đã mời ' + command.nickname + ' ra khỏi phòng.' : 'Đã đóng phòng.')
                    setCommand(null)
                    setRoom(null)
                    await query.refetch()
                  })
                }}
              >
                <p className="admin-info">
                  {command.type === 'kick'
                    ? `Mời ${command.nickname} ra khỏi phòng. Nếu đang trong ván, ván sẽ bị hủy và không tính Elo.`
                    : 'Đóng phòng sẽ đưa mọi người ra ngoài; ván đang chơi bị hủy và không tính Elo.'}
                </p>
                <label>
                  Lý do (người chơi sẽ thấy)
                  <textarea name="reason" required minLength={3} maxLength={300} rows={2} />
                </label>
                {action.error && (
                  <p role="alert" className="field-error">
                    {action.error}
                  </p>
                )}
                <div className="admin-editor-actions">
                  <Button type="button" variant="secondary" disabled={action.busy} onClick={() => setCommand(null)}>
                    Hủy
                  </Button>
                  <Button variant="danger" busy={action.busy}>
                    Xác nhận
                  </Button>
                </div>
              </form>
            )}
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
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="Chưa có trận phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table admin-matches-table">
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
                      <small className="admin-cell-sub" title={m.id}>{shortId(m.id)}</small>
                    </td>
                    <td>{gameLabel(m.game)}</td>
                    <td>{m.participants.map((p) => p.nickname).join(' · ')}</td>
                    <td>{modeLabel(m.mode)}</td>
                    <td>
                      <span className="admin-status">{matchStatusLabel(m.status)}</span>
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
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        m && (
          <div className="admin-detail-sections">
            <section className="surface admin-section">
              <div className="admin-section-heading">
                <h2>Thông tin trận</h2>
                <span className="admin-status">{matchStatusLabel(m.status)}</span>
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
                  {!m.result ? (
                    'Chưa có kết quả'
                  ) : (
                    <>
                      {m.result.draw
                        ? 'Hòa'
                        : 'Thắng: ' +
                          (m.result.winners
                            .map(
                              (w) =>
                                m.participants.find((p) => p.socketId === w || p.accountId === w)?.nickname ?? w
                            )
                            .join(', ') || '—')}
                      {m.result.reason && ' · ' + matchReasonLabel(m.result.reason)}
                      <details className="admin-raw">
                        <summary>Dữ liệu gốc</summary>
                        <pre>{JSON.stringify(m.result, null, 2)}</pre>
                      </details>
                    </>
                  )}
                </dd>
              </dl>
              {m.ratings.map((r) => (
                <p className="hint" key={r.accountId}>
                  Elo: {r.before} → {r.after} · {r.formula}
                </p>
              ))}
              <div className="admin-inline-actions">
                <Link className="btn secondary" to={'/admin/chat?matchId=' + encodeURIComponent(m.id)}>
                  Xem log chat của trận
                </Link>
              </div>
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
const REPORT_STATUSES = ['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED']
export function AdminReports() {
  const f = useFilters(),
    query = useApiQuery<AdminPage<Report>>(
      'admin-reports',
      '/admin/reports?' + new URLSearchParams({ ...Object.fromEntries(f.params), pageSize: '20' })
    ),
    [selected, setSelected] = useState<Report | null>(null),
    [sub, setSub] = useState<'hide' | 'ban' | null>(null),
    action = useAction()
  const close = () => {
    if (action.busy) return
    setSelected(null)
    setSub(null)
  }
  const refresh = async () => {
    const fresh = await query.refetch()
    const again = fresh.data?.items.find((r) => r.id === selected?.id)
    if (again) setSelected(again)
  }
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
          {REPORT_STATUSES.map((v) => (
            <option value={v} key={v}>
              {reportStatusLabel(v)}
            </option>
          ))}
        </select>
      </div>
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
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
                      <span className="admin-status">{reportStatusLabel(r.status)}</span>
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
        onClose={close}
        title="Xử lý báo cáo"
        description={
          selected ? dateTime(selected.createdAt) + ' · ' + reportStatusLabel(selected.status) : ''
        }
      >
        {selected && (
          <div className="admin-form">
            <dl>
              <dt>Nội dung báo cáo</dt>
              <dd>{selected.reason}</dd>
              <dt>Người gửi</dt>
              <dd>{selected.reporterName}</dd>
              <dt>Đối tượng</dt>
              <dd>{selected.targetName || '—'}</dd>
              {selected.roomCode && (
                <>
                  <dt>Phòng</dt>
                  <dd>#{selected.roomCode}</dd>
                </>
              )}
            </dl>
            {selected.messageId && (
              <section aria-label="Tin nhắn bị báo cáo">
                <h3>Tin nhắn bị báo cáo</h3>
                {selected.message ? (
                  <>
                    <p className={'admin-report-message' + (selected.message.hidden ? ' hidden-message' : '')}>
                      <strong>{selected.message.nickname}:</strong> {selected.message.text}
                    </p>
                    <p className="hint">
                      {dateTime(selected.message.sentAt)}
                      {selected.message.hidden && ' · Đã ẩn khỏi phòng chat'}
                    </p>
                  </>
                ) : (
                  <p className="hint">Tin nhắn không còn trong hệ thống.</p>
                )}
              </section>
            )}
            <div className="admin-inline-actions">
              {selected.targetId && (
                <Link className="btn secondary" to={'/admin/users/' + selected.targetId}>
                  Mở hồ sơ đối tượng
                </Link>
              )}
              {selected.roomCode && (
                <>
                  <Link className="btn secondary" to={'/admin/rooms?q=' + selected.roomCode}>
                    Xem phòng
                  </Link>
                  <Link className="btn secondary" to={'/admin/matches?q=' + selected.roomCode}>
                    Trận trong phòng
                  </Link>
                  <Link className="btn secondary" to={'/admin/chat?roomCode=' + selected.roomCode}>
                    Xem log chat
                  </Link>
                </>
              )}
              {selected.messageId && selected.message && !selected.message.hidden && (
                <Button type="button" variant="secondary" onClick={() => setSub('hide')}>
                  Ẩn tin nhắn…
                </Button>
              )}
              {selected.targetId && (
                <Button type="button" variant="danger" onClick={() => setSub('ban')}>
                  Khóa tài khoản…
                </Button>
              )}
            </div>
            {sub === 'hide' && selected.messageId && (
              <form
                className="admin-form surface admin-section"
                aria-label="Ẩn tin nhắn"
                onSubmit={(e) => {
                  e.preventDefault()
                  const reason = String(new FormData(e.currentTarget).get('reason'))
                  void action.run(async () => {
                    await platformApi('/admin/messages/' + selected.messageId + '/hide', {
                      reason,
                      reportId: selected.id
                    })
                    toast('Đã ẩn tin nhắn.')
                    setSub(null)
                    await refresh()
                  })
                }}
              >
                <label>
                  Lý do ẩn tin nhắn
                  <textarea name="reason" required minLength={3} maxLength={300} rows={2} />
                </label>
                <div className="admin-editor-actions">
                  <Button type="button" variant="secondary" disabled={action.busy} onClick={() => setSub(null)}>
                    Hủy
                  </Button>
                  <Button busy={action.busy}>Xác nhận ẩn</Button>
                </div>
              </form>
            )}
            {sub === 'ban' && selected.targetId && (
              <form
                className="admin-form surface admin-section"
                aria-label="Khóa tài khoản đối tượng"
                onSubmit={(e) => {
                  e.preventDefault()
                  const d = new FormData(e.currentTarget)
                  void action.run(async () => {
                    await platformApi('/admin/users/' + selected.targetId + '/ban', {
                      days: Number(d.get('days')),
                      reason: String(d.get('reason'))
                    })
                    toast('Đã khóa tài khoản ' + (selected.targetName ?? '') + '.')
                    setSub(null)
                  })
                }}
              >
                <p className="admin-info">
                  Khóa {selected.targetName ?? 'đối tượng'}: thu hồi phiên và ngắt kết nối đang hoạt động.
                  Chỉ áp dụng cho người chơi đã đăng ký.
                </p>
                <label>
                  Thời hạn
                  <select name="days" defaultValue="7">
                    {[1, 7, 30, 365].map((d) => (
                      <option key={d} value={d}>
                        {d} ngày
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Lý do khóa
                  <textarea name="reason" required minLength={3} maxLength={300} rows={2} />
                </label>
                <div className="admin-editor-actions">
                  <Button type="button" variant="secondary" disabled={action.busy} onClick={() => setSub(null)}>
                    Hủy
                  </Button>
                  <Button variant="danger" busy={action.busy}>
                    Xác nhận khóa
                  </Button>
                </div>
              </form>
            )}
            {selected.status === 'OPEN' || selected.status === 'REVIEWED' ? (
              <form
                className="admin-form"
                aria-label="Kết quả xử lý báo cáo"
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
                <label>
                  Trạng thái mới
                  <select name="status" defaultValue={selected.status === 'OPEN' ? 'REVIEWED' : 'ACTIONED'}>
                    {selected.status === 'OPEN' && (
                      <option value="REVIEWED">{reportStatusLabel('REVIEWED')}</option>
                    )}
                    <option value="ACTIONED">{reportStatusLabel('ACTIONED')}</option>
                    <option value="DISMISSED">{reportStatusLabel('DISMISSED')}</option>
                  </select>
                </label>
                <label>
                  Ghi chú xử lý
                  <textarea name="resolution" required minLength={3} maxLength={500} rows={3} />
                </label>
                <Button busy={action.busy}>Lưu kết quả xử lý</Button>
              </form>
            ) : (
              <p className="admin-info">Báo cáo đã đóng. Ghi chú: {selected.resolution || '—'}</p>
            )}
            {action.error && (
              <p role="alert" className="field-error">
                {action.error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}