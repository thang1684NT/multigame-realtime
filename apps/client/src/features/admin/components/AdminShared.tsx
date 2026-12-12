import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
export function AdminHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="admin-page-heading"><div><span>QUẢN TRỊ / MULTIGAME</span><h1>{title}</h1><p>{description}</p></div>{action}</div>
}
export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const count = Math.max(1, Math.ceil(total / pageSize))
  return <div className="admin-pagination"><span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} trong ${total}` : '0 kết quả'}</span><div><Button variant="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước"><ChevronLeft size={16} /></Button><span>Trang {page} / {count}</span><Button variant="ghost" disabled={page >= count} onClick={() => onChange(page + 1)} aria-label="Trang tiếp"><ChevronRight size={16} /></Button></div></div>
}
export const dateTime = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : '—'
export const roleLabel = (role: string) => ({ ADMIN: 'Quản trị viên', MODERATOR: 'Điều hành viên', PLAYER: 'Người chơi' }[role] ?? role)
