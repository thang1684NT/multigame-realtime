import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import type { AdminAudit as Audit, AdminPage } from '@multigame/contracts/admin'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAppStore } from '../../../stores/app.store'
import { Loading, ErrorState, EmptyState } from '../../../components/feedback/Feedback'
import { Modal } from '../../../components/ui/Modal'
import { auditActionLabel } from '../labels'
import { AdminHeading, ExportButton, Pagination, dateTime, shortId } from './AdminShared'
export default function AdminAudit() {
  const [params, setParams] = useSearchParams(),
    [selected, setSelected] = useState<Audit | null>(null),
    mod = useAppStore((s) => s.account?.role === 'MODERATOR'),
    page = Number(params.get('page') || 1)
  const query = useApiQuery<AdminPage<Audit>>(
    'admin-audit',
    '/admin/audit?' + new URLSearchParams({ ...Object.fromEntries(params), pageSize: '20' })
  )
  const filter = (key: string, value: string) =>
    setParams(
      (p) => {
        if (value) p.set(key, value)
        else p.delete(key)
        p.delete('page')
        return p
      },
      { replace: true }
    )
  return (
    <>
      <AdminHeading
        title="Nhật ký quản trị"
        description={
          mod
            ? 'Lịch sử các thao tác do bạn thực hiện.'
            : 'Tra cứu người thực hiện, lý do và thay đổi trong hệ thống.'
        }
        action={<ExportButton kind="audit" params={params} />}
      />
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search size={16} />
          <input
            aria-label="Tìm nhật ký"
            placeholder="Hành động, ID người thực hiện hoặc đối tượng…"
            value={params.get('q') || ''}
            onChange={(e) => filter('q', e.target.value)}
          />
        </label>
        <input
          aria-label="Từ ngày"
          type="date"
          value={params.get('from') || ''}
          onChange={(e) => filter('from', e.target.value)}
        />
        <input
          aria-label="Đến ngày"
          type="date"
          value={params.get('to') || ''}
          onChange={(e) => filter('to', e.target.value)}
        />
      </div>
      {params.get('targetId') && (
        <p className="admin-info">
          Đang lọc đối tượng: {params.get('targetId')}{' '}
          <button className="text-link" onClick={() => filter('targetId', '')}>
            Bỏ lọc
          </button>
        </p>
      )}
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="Chưa có nhật ký phù hợp" />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Người thực hiện</th>
                  <th>Hành động</th>
                  <th>Đối tượng</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((a) => (
                  <tr key={a.id}>
                    <td className="muted">{dateTime(a.createdAt)}</td>
                    <td>
                      {a.actorName}
                      <small className="admin-cell-sub" title={a.actorId}>{shortId(a.actorId)}</small>
                    </td>
                    <td>
                      <span className="admin-status" title={a.action}>{auditActionLabel(a.action)}</span>
                    </td>
                    <td title={a.targetName || undefined}>{a.targetName ? shortId(a.targetName) : 'Hệ thống'}</td>
                    <td>
                      <button className="text-link" onClick={() => setSelected(a)}>
                        Xem thay đổi
                      </button>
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
        wide
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Chi tiết nhật ký"
        description={selected ? auditActionLabel(selected.action) + ' (' + selected.action + ') · ' + dateTime(selected.createdAt) : ''}
      >
        {selected && (
          <div className="admin-audit-detail">
            <dl>
              <dt>Người thực hiện</dt>
              <dd>{selected.actorName}</dd>
              <dt>Đối tượng</dt>
              <dd>{selected.targetName || 'Hệ thống'}</dd>
              <dt>Mã đối tượng</dt>
              <dd>{selected.targetId || '—'}</dd>
            </dl>
            <pre>{JSON.stringify(selected.details, null, 2)}</pre>
            <Link to={'/admin/audit?actorId=' + selected.actorId} onClick={() => setSelected(null)}>
              Xem tất cả thao tác của người này
            </Link>
          </div>
        )}
      </Modal>
    </>
  )
}
