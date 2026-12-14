import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Bot,
  ClipboardList,
  Coins,
  DoorOpen,
  Flag,
  Gamepad2,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  Palette,
  Scale,
  Search,
  Settings,
  Swords,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  X
} from 'lucide-react'
import type { AdminPage, AdminUser } from '@multigame/contracts/admin'
import { Avatar } from '../../../components/common/Avatar'
import { platformApi } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { roleLabel } from '../labels'

type PaletteItem = {
  key: string
  section: string
  title: string
  subtitle: string
  icon: ReactNode
  hint?: string
  run: () => void
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')

const PAGES: { path: string; name: string; icon: ReactNode; hint: string; keywords: string; admin?: boolean }[] = [
  { path: 'dashboard', name: 'Tổng quan', icon: <LayoutDashboard size={16} />, hint: 'G D', keywords: 'dashboard tong quan van hanh' },
  { path: 'users', name: 'Người dùng', icon: <Users size={16} />, hint: 'G U', keywords: 'nguoi dung nguoi choi tai khoan users' },
  { path: 'wallets', name: 'Ví & quà tặng', icon: <Wallet size={16} />, hint: '', keywords: 'vi qua tang xu wallet', admin: true },
  { path: 'xu-finance', name: 'Tài chính Xu', icon: <Coins size={16} />, hint: '', keywords: 'tai chinh xu he thong xu finance escrow', admin: true },
  { path: 'topups', name: 'Đơn nạp PayOS', icon: <Wallet size={16} />, hint: '', keywords: 'don nap payos topup nap tien', admin: true },
  { path: 'skins', name: 'Skin & cửa hàng', icon: <Palette size={16} />, hint: '', keywords: 'skin cua hang shop cosmetics', admin: true },
  { path: 'reports', name: 'Báo cáo vi phạm', icon: <Flag size={16} />, hint: 'G R', keywords: 'bao cao vi pham report' },
  { path: 'appeals', name: 'Kháng cáo khóa', icon: <Scale size={16} />, hint: '', keywords: 'khang cao khoa appeal' },
  { path: 'chat', name: 'Log chat', icon: <MessagesSquare size={16} />, hint: '', keywords: 'log chat tin nhan' },
  { path: 'rooms', name: 'Phòng hoạt động', icon: <DoorOpen size={16} />, hint: '', keywords: 'phong hoat dong room' },
  { path: 'virtual-rooms', name: 'Phòng ảo', icon: <Bot size={16} />, hint: '', keywords: 'phong ao virtual rooms bot ai tu dong tai chinh lich su', admin: true },
  { path: 'matches', name: 'Trận đấu', icon: <Swords size={16} />, hint: 'G M', keywords: 'tran dau match lich su' },
  { path: 'games', name: 'Trò chơi', icon: <Gamepad2 size={16} />, hint: '', keywords: 'tro choi game catalog', admin: true },
  { path: 'word-sets', name: 'Bộ từ', icon: <BookOpen size={16} />, hint: '', keywords: 'bo tu word sets pictionary', admin: true },
  { path: 'seasons', name: 'Mùa xếp hạng', icon: <Trophy size={16} />, hint: '', keywords: 'mua xep hang season elo', admin: true },
  { path: 'notices', name: 'Thông báo & bảo trì', icon: <Megaphone size={16} />, hint: '', keywords: 'thong bao bao tri notice maintenance', admin: true },
  { path: 'audit', name: 'Nhật ký hoạt động', icon: <ClipboardList size={16} />, hint: 'G A', keywords: 'nhat ky hoat dong audit' },
  { path: 'settings', name: 'Cấu hình', icon: <Settings size={16} />, hint: '', keywords: 'cau hinh settings he thong', admin: true }
]

export default function AdminCommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate(),
    account = useAppStore((s) => s.account),
    isAdmin = account?.role === 'ADMIN'
  const [query, setQuery] = useState(''),
    [users, setUsers] = useState<AdminUser[]>([]),
    [active, setActive] = useState(0),
    inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setUsers([])
    setActive(0)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = setTimeout(() => inputRef.current?.focus(), 30)
    return () => {
      document.body.style.overflow = previous
      clearTimeout(timer)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const text = query.trim()
    if (text.length < 2) {
      setUsers([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void platformApi<AdminPage<AdminUser>>('/admin/users?q=' + encodeURIComponent(text) + '&pageSize=6')
        .then((page) => {
          if (!cancelled) setUsers(page.items)
        })
        .catch(() => {
          if (!cancelled) setUsers([])
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, query])

  useEffect(() => setActive(0), [query, users])

  if (!open) return null

  const go = (path: string) => () => {
    onClose()
    navigate(path)
  }
  const needle = normalize(query.trim())
  const matches = (text: string) => !needle || normalize(text).includes(needle)

  const items: PaletteItem[] = [
    ...PAGES.filter((p) => (!p.admin || isAdmin) && matches(p.name + ' ' + p.keywords)).map((p) => ({
      key: 'page-' + p.path,
      section: 'Điều hướng',
      title: p.name,
      subtitle: 'Trang quản trị · /admin/' + p.path,
      icon: p.icon,
      hint: p.hint || undefined,
      run: go('/admin/' + p.path)
    })),
    ...users
      .filter((u) => matches((u.displayName + ' ' + (u.username || '') + ' ' + (u.email || ''))))
      .map((u) => ({
        key: 'user-' + u.id,
        section: 'Người dùng',
        title: u.displayName,
        subtitle:
          '@' + (u.username || 'khách') + ' · ' + roleLabel(u.role) + (u.online ? ' · Đang trực tuyến' : ''),
        icon: <Avatar name={u.displayName} src={u.avatarUrl} small />,
        hint: 'Xem hồ sơ',
        run: go('/admin/users/' + u.id)
      })),
    ...(isAdmin && matches('tạo tài khoản create user')
      ? [
          {
            key: 'action-create',
            section: 'Hành động nhanh',
            title: 'Tạo tài khoản',
            subtitle: 'Mở biểu mẫu tạo người dùng mới',
            icon: <UserPlus size={16} />,
            hint: '⌘ N',
            run: go('/admin/users?create=1')
          } satisfies PaletteItem
        ]
      : []),
    ...(matches('báo cáo chờ xử lý mở reports')
      ? [
          {
            key: 'action-reports',
            section: 'Hành động nhanh',
            title: 'Mở báo cáo chờ xử lý',
            subtitle: 'Hàng đợi báo cáo vi phạm đang mở',
            icon: <Flag size={16} />,
            run: go('/admin/reports?status=OPEN')
          } satisfies PaletteItem
        ]
      : [])
  ]

  const sections = ['Điều hướng', 'Người dùng', 'Hành động nhanh'].filter((s) =>
    items.some((item) => item.section === s)
  )
  const flatIndex = (key: string) => items.findIndex((item) => item.key === key)

  const runActive = () => {
    const item = items[active]
    if (item) item.run()
  }

  return (
    <>
      <div className="admin-palette-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className="admin-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm và lệnh nhanh"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
        }}
      >
        <div className="admin-palette-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                if (items.length) setActive((a) => (a + 1) % items.length)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                if (items.length) setActive((a) => (a - 1 + items.length) % items.length)
              } else if (event.key === 'Enter') {
                event.preventDefault()
                runActive()
              }
            }}
            placeholder="Tìm trang, người dùng hoặc hành động…"
            aria-label="Tìm kiếm và lệnh nhanh"
            autoComplete="off"
          />
          <button type="button" className="icon-button" aria-label="Đóng tìm kiếm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="admin-palette-body">
          {sections.map((section) => (
            <div key={section}>
              <div className="admin-palette-section">{section}</div>
              {items
                .filter((item) => item.section === section)
                .map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={flatIndex(item.key) === active ? 'admin-palette-item active' : 'admin-palette-item'}
                    aria-selected={flatIndex(item.key) === active}
                    onMouseEnter={() => setActive(flatIndex(item.key))}
                    onClick={item.run}
                  >
                    <span className="admin-palette-icon">{item.icon}</span>
                    <span className="admin-palette-copy">
                      <strong>{item.title}</strong>
                      <span>{item.subtitle}</span>
                    </span>
                    {item.hint && <span className="admin-palette-hint">{item.hint}</span>}
                  </button>
                ))}
            </div>
          ))}
          {!items.length && (
            <div className="admin-palette-empty">
              <strong>Không tìm thấy kết quả</strong>
              Thử tên trang, username hoặc hành động khác.
            </div>
          )}
        </div>
        <div className="admin-palette-foot">
          <span>
            <span className="admin-kbd">↑</span> <span className="admin-kbd">↓</span> di chuyển
          </span>
          <span>
            <span className="admin-kbd">↵</span> chọn
          </span>
          <span>
            <span className="admin-kbd">esc</span> đóng
          </span>
        </div>
      </div>
    </>
  )
}
