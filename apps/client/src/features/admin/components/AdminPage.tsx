import { Activity, Flag, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Field, Input } from '../../../components/ui/Field'
import { useAction } from '../../../hooks/useAction'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import AdminCatalog from './AdminCatalog'
type Report = {
  id: string
  reason: string
  status: string
  targetId: string | null
  messageId: string | null
  createdAt: string
  resolution?: string
}
type Audit = {
  id: string
  actorId: string
  action: string
  targetId: string | null
  createdAt: string
}
type Overview = { accounts: number; matches: number; reports: Report[]; audit: Audit[] }
export default function AdminPage() {
  const [tab, setTab] = useState('reports'),
    [query, setQuery] = useState(''),
    overview = useApiQuery<Overview>('admin', '/admin/overview'),
    action = useAction(),
    dialog = useDialog(),
    account = useAppStore((state) => state.account)
  const act = (fn: () => Promise<unknown>) =>
    action.run(async () => {
      await fn()
      await overview.refetch()
      toast('Đã cập nhật.')
    })
  return (
    <>
      <PageHeading
        eyebrow="VẬN HÀNH MULTIGAME"
        title="Quản trị"
        description="Giữ cuộc chơi công bằng và thoải mái."
        action={account?.role === 'ADMIN' && <Link className="btn secondary" to="/admin/skins">Skin & cửa hàng</Link>}
      />
      <section className="surface admin-panel">
        <div className="admin-summary">
          <span>
            <ShieldCheck size={18} />
            {overview.data?.accounts ?? '—'} người dùng
          </span>
          <span>
            <Activity size={18} />
            {overview.data?.matches ?? '—'} trận
          </span>
        </div>
        <div className="segmented-tabs">
          {[
            ['reports', 'Báo cáo'],
            ['audit', 'Nhật ký'],
            ...(account?.role === 'ADMIN'
              ? [
                  ['catalog', 'Game & bộ từ'],
                  ['seasons', 'Mùa giải']
                ]
              : [])
          ].map(([key, label]) => (
            <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
        {overview.isLoading ? (
          <Loading />
        ) : overview.error ? (
          <ErrorState message={overview.error.message} retry={() => void overview.refetch()} />
        ) : (
          <>
            {tab === 'reports' && (
              <>
                <Field id="report-search" label="Tìm báo cáo">
                  <Input
                    id="report-search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Nội dung hoặc trạng thái…"
                  />
                </Field>
                {!overview.data?.reports.length && <EmptyState title="Chưa có báo cáo" />}
                {overview.data?.reports
                  .filter((report) =>
                    `${report.reason} ${report.status}`.toLowerCase().includes(query.toLowerCase())
                  )
                  .map((report) => (
                    <article className="report-card" key={report.id}>
                      <div className="section-heading">
                        <span className="tag">{report.status}</span>
                        <small>{new Date(report.createdAt).toLocaleString('vi-VN')}</small>
                      </div>
                      <p>{report.reason}</p>
                      {report.resolution && <p className="hint">Ghi chú: {report.resolution}</p>}
                      <div className="editor-actions">
                        {[
                          ['REVIEWED', 'Đã xem'],
                          ['ACTIONED', 'Đã xử lý'],
                          ['DISMISSED', 'Bỏ qua']
                        ].map(([status, label]) => (
                          <Button
                            variant="secondary"
                            key={status}
                            busy={action.busy}
                            onClick={() =>
                              void act(async () => {
                                const resolution = await dialog.prompt('Ghi chú xử lý báo cáo', 3)
                                if (resolution)
                                  await platformApi(
                                    '/admin/reports/' + report.id,
                                    { status, resolution },
                                    'PATCH'
                                  )
                              })
                            }
                          >
                            {label}
                          </Button>
                        ))}
                        {report.messageId && (
                          <Button
                            variant="secondary"
                            busy={action.busy}
                            onClick={() =>
                              void act(async () => {
                                if (await dialog.confirm('Ẩn tin nhắn bị báo cáo?'))
                                  await platformApi(
                                    '/admin/messages/' + report.messageId + '/hide',
                                    {}
                                  )
                              })
                            }
                          >
                            Ẩn tin
                          </Button>
                        )}
                        {report.targetId && (
                          <>
                            <Button
                              variant="danger"
                              busy={action.busy}
                              onClick={() =>
                                void act(async () => {
                                  const reason = await dialog.prompt(
                                    'Lý do khóa tài khoản 7 ngày',
                                    3
                                  )
                                  if (reason)
                                    await platformApi('/admin/ban', {
                                      targetId: report.targetId,
                                      days: 7,
                                      reason
                                    })
                                })
                              }
                            >
                              Khóa 7 ngày
                            </Button>
                            <Button
                              variant="secondary"
                              busy={action.busy}
                              onClick={() =>
                                void act(async () => {
                                  if (await dialog.confirm('Mở khóa tài khoản này?'))
                                    await platformApi('/admin/ban', {
                                      targetId: report.targetId,
                                      days: 0,
                                      reason: 'Mở khóa sau khi xem xét'
                                    })
                                })
                              }
                            >
                              Mở khóa
                            </Button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
              </>
            )}
            {tab === 'audit' &&
              (overview.data?.audit.length ? (
                <div className="audit-list">
                  {overview.data.audit.map((item) => (
                    <article key={item.id}>
                      <Flag size={16} />
                      <div>
                        <strong>{item.action}</strong>
                        <p>
                          {item.actorId} → {item.targetId ?? 'Hệ thống'}
                        </p>
                        <small>{new Date(item.createdAt).toLocaleString('vi-VN')}</small>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState title="Chưa có hoạt động quản trị" />
              ))}
            {tab === 'catalog' && <AdminCatalog />}
            {tab === 'seasons' && (
              <form
                className="compact-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  void act(() =>
                    platformApi('/admin/seasons', {
                      name: data.get('name'),
                      startsAt: new Date(String(data.get('start'))).toISOString(),
                      endsAt: new Date(String(data.get('end'))).toISOString()
                    })
                  )
                }}
              >
                <h2>Tạo mùa xếp hạng</h2>
                <Field id="season-name" label="Tên mùa">
                  <Input id="season-name" name="name" required minLength={3} />
                </Field>
                <Field id="season-start" label="Bắt đầu">
                  <Input id="season-start" name="start" type="datetime-local" required />
                </Field>
                <Field id="season-end" label="Kết thúc">
                  <Input id="season-end" name="end" type="datetime-local" required />
                </Field>
                <Button busy={action.busy}>Tạo mùa giải</Button>
              </form>
            )}
          </>
        )}
      </section>
    </>
  )
}
