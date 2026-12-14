import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { useAppStore } from '../../../stores/app.store'
import { toast } from '../../../stores/feedback.store'
import { ADMIN_SESSION_EXPIRED, requestStepUp, STEP_UP_REQUIRED } from '../step-up'
export function AdminHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="admin-page-heading"><div><span>QUẢN TRỊ / MULTIGAME</span><h1>{title}</h1><p>{description}</p></div>{action}</div>
}
export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const count = Math.max(1, Math.ceil(total / pageSize))
  const pages: (number | '…')[] = []
  if (count <= 7) {
    for (let n = 1; n <= count; n++) pages.push(n)
  } else {
    pages.push(1)
    const from = Math.max(2, page - 1),
      to = Math.min(count - 1, page + 1)
    if (from > 2) pages.push('…')
    for (let n = from; n <= to; n++) pages.push(n)
    if (to < count - 1) pages.push('…')
    pages.push(count)
  }
  return <div className="admin-pagination"><span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} trong ${total}` : '0 kết quả'}</span><div><Button variant="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước"><ChevronLeft size={16} /></Button>{pages.map((n, i) => n === '…' ? <span key={'e' + i} aria-hidden="true">…</span> : <Button key={n} variant="ghost" className={n === page ? 'active admin-page-number' : 'admin-page-number'} aria-label={'Trang ' + n} aria-current={n === page ? 'page' : undefined} onClick={() => onChange(n)}>{n}</Button>)}<span aria-hidden="true" className="sr-only">Trang {page} / {count}</span><Button variant="ghost" disabled={page >= count} onClick={() => onChange(page + 1)} aria-label="Trang tiếp"><ChevronRight size={16} /></Button></div></div>
}
export const dateTime = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : '—'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Shortens raw UUIDs for display; keep the full value in a title/copy action where needed. */
export const shortId = (value: string) => (UUID_RE.test(value) ? value.slice(0, 8) + '…' : value)
export { roleLabel } from '../labels'

/** ADMIN-only CSV download of the list as currently filtered. Errors (400/403/429) are shown as a toast. */
export function ExportButton({ kind, params }: { kind: 'users' | 'audit' | 'wallet'; params: URLSearchParams }) {
  const [busy, setBusy] = useState(false)
  const isAdmin = useAppStore((s) => s.account?.role === 'ADMIN')
  if (!isAdmin) return null
  const run = async () => {
    setBusy(true)
    try {
      const query = new URLSearchParams(params)
      query.delete('page')
      query.delete('pageSize')
      const download = () => fetch('/api/admin/export/' + kind + '?' + query, { credentials: 'include' })
      let response = await download()
      if (!response.ok) {
        let body = (await response.json().catch(() => null)) as { error?: string; code?: string } | null
        // Exports need the password again (5 minutes); ask once and retry.
        if (body?.code === STEP_UP_REQUIRED && (await requestStepUp())) {
          response = await download()
          body = response.ok ? null : ((await response.json().catch(() => null)) as typeof body)
        }
        if (body?.code === 'ADMIN_IDLE') window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED))
        if (!response.ok) throw new Error(body?.error ?? 'Không xuất được dữ liệu.')
      }
      const name =
        /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `multigame-${kind}.csv`
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast('Đã xuất ' + name + '.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Không xuất được dữ liệu.', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button type="button" variant="secondary" busy={busy} onClick={() => void run()}>
      <Download size={16} />
      Xuất CSV
    </Button>
  )
}