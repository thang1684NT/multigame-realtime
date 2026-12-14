import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { AdminHeading, Pagination, dateTime } from './AdminShared'
import { appealStatusLabel, gameLabel } from '../labels'

type Paged<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number }
function useParam() {
  const [params, setParams] = useSearchParams()
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v) p.set(k, v)
        else p.delete(k)
        if (k !== 'page') p.delete('page')
        return p
      },
      { replace: true }
    )
  return { params, set, page: Number(params.get('page') || 1) }
}

/* ------------------------------------------------------------------ announcements & maintenance */
type Announcement = {
  id: string
  text: string
  level: 'INFO' | 'WARNING'
  createdAt: string
  endsAt: string | null
  endedAt: string | null
  active: boolean
}
type NoticesAdmin = { announcements: Announcement[]; maintenance: { enabled: boolean; message: string } }

export function AdminNotices() {
  const query = useApiQuery<NoticesAdmin>('admin-notices', '/admin/notices'),
    create = useAction(),
    maintenance = useAction(),
    end = useAction()
  const [level, setLevel] = useState<'INFO' | 'WARNING'>('INFO')
  const data = query.data
  return (
    <>
      <AdminHeading
        title="Thông báo & bảo trì"
        description="Gửi thông báo tới mọi người chơi đang trực tuyến và bật chế độ bảo trì khi cần."
      />
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        data && (
          <div className="admin-detail-sections">
            <section className="surface admin-section" aria-labelledby="maintenance-heading">
              <div className="admin-section-heading">
                <h2 id="maintenance-heading">Chế độ bảo trì</h2>
                <span className={'admin-status' + (data.maintenance.enabled ? ' danger' : '')}>
                  {data.maintenance.enabled ? 'Đang bảo trì' : 'Đang tắt'}
                </span>
              </div>
              <p className="hint">
                Khi bật: người chơi không tạo phòng, không ghép trận và không bắt đầu ván mới; các ván đang chơi vẫn
                tiếp tục đến khi kết thúc. Quản trị viên không bị chặn.
              </p>
              <form
                className="admin-form"
                aria-label="Cập nhật chế độ bảo trì"
                onSubmit={(e) => {
                  e.preventDefault()
                  const d = new FormData(e.currentTarget)
                  const enabled = !data.maintenance.enabled
                  void maintenance.run(async () => {
                    await platformApi(
                      '/admin/maintenance',
                      { enabled, message: String(d.get('message') ?? ''), reason: String(d.get('reason')) },
                      'PUT'
                    )
                    toast(enabled ? 'Đã bật chế độ bảo trì.' : 'Đã tắt chế độ bảo trì.')
                    e.currentTarget?.reset()
                    await query.refetch()
                  })
                }}
              >
                {!data.maintenance.enabled && (
                  <label>
                    Lời nhắn cho người chơi (không bắt buộc)
                    <textarea name="message" maxLength={300} rows={2} placeholder="Để trống để dùng lời nhắn mặc định" />
                  </label>
                )}
                {data.maintenance.enabled && data.maintenance.message && (
                  <p className="admin-info">Lời nhắn hiện tại: {data.maintenance.message}</p>
                )}
                <label>
                  Lý do (ghi vào nhật ký)
                  <input name="reason" required minLength={3} maxLength={300} />
                </label>
                <Button variant={data.maintenance.enabled ? 'primary' : 'danger'} busy={maintenance.busy}>
                  {data.maintenance.enabled ? 'Tắt bảo trì' : 'Bật bảo trì'}
                </Button>
                {maintenance.error && (
                  <p role="alert" className="field-error">
                    {maintenance.error}
                  </p>
                )}
              </form>
            </section>
            <section className="surface admin-section" aria-labelledby="announce-heading">
              <h2 id="announce-heading">Tạo thông báo</h2>
              <form
                className="admin-form"
                aria-label="Tạo thông báo toàn hệ thống"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  const d = new FormData(form)
                  const ends = String(d.get('endsAt') || '')
                  void create.run(async () => {
                    await platformApi('/admin/announcements', {
                      text: String(d.get('text')),
                      level,
                      endsAt: ends ? new Date(ends).toISOString() : null
                    })
                    toast('Đã gửi thông báo tới người chơi.')
                    form.reset()
                    setLevel('INFO')
                    await query.refetch()
                  })
                }}
              >
                <label>
                  Nội dung thông báo
                  <textarea name="text" required minLength={3} maxLength={300} rows={3} />
                </label>
                <label>
                  Mức độ
                  <select value={level} onChange={(e) => setLevel(e.target.value as 'INFO' | 'WARNING')}>
                    <option value="INFO">Thông tin</option>
                    <option value="WARNING">Cảnh báo</option>
                  </select>
                </label>
                <label>
                  Tự kết thúc lúc (không bắt buộc, tối đa 30 ngày)
                  <input name="endsAt" type="datetime-local" />
                </label>
                <Button busy={create.busy}>Gửi thông báo</Button>
                {create.error && (
                  <p role="alert" className="field-error">
                    {create.error}
                  </p>
                )}
              </form>
            </section>
            <section className="surface admin-section admin-wide-section" aria-labelledby="announce-list-heading">
              <h2 id="announce-list-heading">Thông báo gần đây</h2>
              {!data.announcements.length ? (
                <EmptyState title="Chưa có thông báo nào" />
              ) : (
                <ul className="admin-notice-list">
                  {data.announcements.map((a) => (
                    <li key={a.id} className={a.level === 'WARNING' ? 'warning' : ''}>
                      <div>
                        <p>{a.text}</p>
                        <small className="muted">
                          {a.level === 'WARNING' ? 'Cảnh báo' : 'Thông tin'} · {dateTime(a.createdAt)}
                          {a.endsAt && ' · tự kết thúc ' + dateTime(a.endsAt)}
                        </small>
                      </div>
                      {a.active ? (
                        <Button
                          type="button"
                          variant="secondary"
                          busy={end.busy}
                          onClick={() =>
                            void end.run(async () => {
                              await platformApi('/admin/announcements/' + a.id + '/end', {})
                              toast('Đã kết thúc thông báo.')
                              await query.refetch()
                            })
                          }
                        >
                          Kết thúc
                        </Button>
                      ) : (
                        <span className="admin-status">Đã kết thúc</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {end.error && (
                <p role="alert" className="field-error">
                  {end.error}
                </p>
              )}
            </section>
          </div>
        )
      )}
    </>
  )
}

/* ------------------------------------------------------------------ ban appeals */
type Appeal = {
  id: string
  accountId: string
  text: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  note: string | null
  createdAt: string
  reviewedAt: string | null
  bannedUntil: string
  reviewerName: string | null
  stillBanned: boolean
  account: { id: string; displayName: string; username: string | null; role: string } | null
}

export function AdminAppeals() {
  const f = useParam(),
    status = f.params.get('status') ?? 'PENDING',
    query = useApiQuery<Paged<Appeal> & { available: boolean }>(
      'admin-appeals',
      '/admin/appeals?' + new URLSearchParams({ ...(status ? { status } : {}), page: String(f.page), pageSize: '20' })
    ),
    [selected, setSelected] = useState<Appeal | null>(null),
    action = useAction()
  return (
    <>
      <AdminHeading
        title="Kháng cáo khóa tài khoản"
        description="Người chơi bị khóa gửi kháng cáo (một lần cho mỗi lần khóa). Chấp nhận sẽ mở khóa ngay."
      />
      <div className="admin-toolbar">
        <select aria-label="Trạng thái kháng cáo" value={status} onChange={(e) => f.set('status', e.target.value)}>
          <option value="">Mọi trạng thái</option>
          {['PENDING', 'ACCEPTED', 'REJECTED'].map((s) => (
            <option key={s} value={s}>
              {appealStatusLabel(s)}
            </option>
          ))}
        </select>
      </div>
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : query.data && !query.data.available ? (
          <EmptyState title="Chức năng kháng cáo chưa sẵn sàng: cơ sở dữ liệu chưa được cập nhật (migration ban_appeals)." />
        ) : !query.data?.items.length ? (
          <EmptyState title="Không có kháng cáo phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Người chơi</th>
                  <th>Nội dung</th>
                  <th>Trạng thái</th>
                  <th>Gửi lúc</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.account ? <Link to={'/admin/users/' + a.accountId}>{a.account.displayName}</Link> : '—'}
                    </td>
                    <td className="admin-wrap">{a.text.slice(0, 150)}</td>
                    <td>
                      <span className="admin-status">{appealStatusLabel(a.status)}</span>
                    </td>
                    <td className="muted">{dateTime(a.createdAt)}</td>
                    <td>
                      <button className="text-link" onClick={() => setSelected(a)}>
                        {a.status === 'PENDING' ? 'Xem / xử lý' : 'Xem'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={f.page} pageSize={20} total={query.data?.total ?? 0} onChange={(n) => f.set('page', String(n))} />
      </section>
      <Modal
        open={Boolean(selected)}
        wide
        onClose={() => !action.busy && setSelected(null)}
        title="Kháng cáo khóa tài khoản"
        description={selected ? dateTime(selected.createdAt) + ' · ' + appealStatusLabel(selected.status) : ''}
      >
        {selected && (
          <div className="admin-form">
            <dl>
              <dt>Người chơi</dt>
              <dd>
                {selected.account?.displayName ?? '—'}
                {selected.account?.username && ' (@' + selected.account.username + ')'}
              </dd>
              <dt>Khóa đến</dt>
              <dd>
                {dateTime(selected.bannedUntil)}
                {!selected.stillBanned && ' · hiện không còn bị khóa'}
              </dd>
              <dt>Nội dung kháng cáo</dt>
              <dd className="admin-wrap">{selected.text}</dd>
              {selected.status !== 'PENDING' && (
                <>
                  <dt>Người xử lý</dt>
                  <dd>
                    {selected.reviewerName ?? '—'} · {dateTime(selected.reviewedAt)}
                  </dd>
                  <dt>Ghi chú</dt>
                  <dd>{selected.note ?? '—'}</dd>
                </>
              )}
            </dl>
            <div className="admin-inline-actions">
              <Link className="btn secondary" to={'/admin/users/' + selected.accountId}>
                Mở hồ sơ và lịch sử khóa
              </Link>
            </div>
            {selected.status === 'PENDING' && (
              <form
                className="admin-form"
                aria-label="Quyết định kháng cáo"
                onSubmit={(e) => {
                  e.preventDefault()
                  const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
                  const decision = submitter?.value === 'ACCEPT' ? 'ACCEPT' : 'REJECT'
                  const note = String(new FormData(e.currentTarget).get('note'))
                  void action.run(async () => {
                    await platformApi('/admin/appeals/' + selected.id + '/review', { decision, note })
                    toast(decision === 'ACCEPT' ? 'Đã chấp nhận kháng cáo và mở khóa.' : 'Đã từ chối kháng cáo.')
                    setSelected(null)
                    await query.refetch()
                  })
                }}
              >
                <label>
                  Ghi chú gửi người chơi
                  <textarea name="note" required minLength={3} maxLength={300} rows={2} />
                </label>
                <div className="admin-editor-actions">
                  <Button name="decision" value="REJECT" variant="secondary" busy={action.busy}>
                    Từ chối
                  </Button>
                  <Button name="decision" value="ACCEPT" busy={action.busy}>
                    Chấp nhận và mở khóa
                  </Button>
                </div>
              </form>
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

/* ------------------------------------------------------------------ chat log */
type ChatLog = Paged<{ id: string; roomId: string; nickname: string; text: string; kind: string; sentAt: string; hidden: boolean }> & {
  roomCode: string
  match: { id: string; game: string; startedAt: string; endedAt: string | null } | null
  rooms: { id: string; name: string; game: string; createdAt: string }[]
}

export function AdminChatLog() {
  const f = useParam(),
    roomCode = f.params.get('roomCode') ?? '',
    matchId = f.params.get('matchId') ?? '',
    q = f.params.get('q') ?? '',
    [draft, setDraft] = useState(roomCode)
  const target: Record<string, string> | null = matchId
    ? { matchId }
    : /^[A-Z2-9]{6}$/.test(roomCode)
      ? { roomCode }
      : null
  const query = useApiQuery<ChatLog>(
    'admin-chat',
    '/admin/chat?' + new URLSearchParams({ ...(target ?? {}), ...(q ? { q } : {}), page: String(f.page), pageSize: '50' }),
    Boolean(target)
  )
  const roomName = new Map(query.data?.rooms.map((r) => [r.id, r.name]))
  return (
    <>
      <AdminHeading
        title="Log chat"
        description="Chỉ xem: tin nhắn theo phòng hoặc theo một trận đấu để xử lý báo cáo. Tin đã ẩn vẫn hiển thị kèm nhãn."
      />
      <form
        className="admin-toolbar admin-inline-form"
        aria-label="Chọn phòng"
        onSubmit={(e) => {
          e.preventDefault()
          f.set('matchId', '')
          f.set('roomCode', draft.trim().toUpperCase())
        }}
      >
        <label>
          Mã phòng
          <input
            value={draft}
            maxLength={6}
            pattern="[A-Za-z2-9]{6}"
            title="Mã phòng gồm 6 ký tự"
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <Button variant="secondary">Xem log</Button>
        {target && (
          <label className="admin-search">
            <Search size={16} />
            <input
              aria-label="Tìm trong log chat"
              placeholder="Nội dung hoặc tên…"
              value={q}
              maxLength={80}
              onChange={(e) => f.set('q', e.target.value)}
            />
          </label>
        )}
      </form>
      {query.data?.match && (
        <p className="admin-info">
          Trận {gameLabel(query.data.match.game)} #{query.data.roomCode}: {dateTime(query.data.match.startedAt)} —{' '}
          {dateTime(query.data.match.endedAt)} ·{' '}
          <Link to={'/admin/matches/' + encodeURIComponent(query.data.match.id)}>Mở trận</Link> ·{' '}
          <Link to={'/admin/chat?roomCode=' + query.data.roomCode}>Xem cả phòng</Link>
        </p>
      )}
      <section className="surface admin-table-panel">
        {!target ? (
          <EmptyState title="Nhập mã phòng (hoặc mở từ báo cáo / trận đấu) để xem log chat." />
        ) : query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="Không có tin nhắn nào" />
        ) : (
          <ol className="admin-chat-log" aria-label={'Log chat phòng ' + query.data.roomCode}>
            {query.data.items.map((m) => (
              <li key={m.id} className={m.hidden ? 'hidden-message' : ''}>
                <div>
                  <strong>{m.nickname}</strong>
                  <time dateTime={m.sentAt}>{dateTime(m.sentAt)}</time>
                  {query.data.rooms.length > 1 && <small className="muted">{roomName.get(m.roomId)}</small>}
                  {m.hidden && <span className="admin-status danger">Đã ẩn</span>}
                </div>
                <p>{m.text}</p>
              </li>
            ))}
          </ol>
        )}
        {target && (
          <Pagination page={f.page} pageSize={50} total={query.data?.total ?? 0} onChange={(n) => f.set('page', String(n))} />
        )}
      </section>
    </>
  )
}
