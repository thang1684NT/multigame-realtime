import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flag,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  Search,
  Sun,
  Trophy,
  Users,
  Wallet,
  Coins,
  DoorOpen,
  Swords,
  Settings,
  BookOpen,
  Megaphone,
  Scale,
  MessagesSquare
} from 'lucide-react'
import { useAppStore } from '../../../stores/app.store'
import { useTheme } from '../../../app/providers/ThemeProvider'
import { Avatar } from '../../../components/common/Avatar'
import { Modal } from '../../../components/ui/Modal'
import { useDialog } from '../../../components/ui/DialogProvider'
import { authService } from '../../auth/services/auth.service'
import { queryClient } from '../../../lib/query-client'
import { AdminStepUpDialog } from './AdminStepUp'
import AdminCommandPalette from './AdminCommandPalette'
import { ADMIN_SESSION_EXPIRED } from '../step-up'
import '../../../styles/admin.css'
type NavItem = { path: string; name: string; icon: typeof LayoutDashboard; admin?: boolean }
const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: 'Tổng quan',
    items: [{ path: 'dashboard', name: 'Tổng quan', icon: LayoutDashboard }]
  },
  {
    label: 'Người chơi',
    items: [
      { path: 'users', name: 'Người dùng', icon: Users },
      { path: 'wallets', name: 'Ví & quà tặng', icon: Wallet, admin: true },
      { path: 'xu-finance', name: 'Tài chính Xu', icon: Coins, admin: true },
      { path: 'topups', name: 'Đơn nạp PayOS', icon: Wallet, admin: true },
      { path: 'skins', name: 'Skin & cửa hàng', icon: Palette, admin: true }
    ]
  },
  {
    label: 'Vận hành',
    items: [
      { path: 'reports', name: 'Báo cáo vi phạm', icon: Flag },
      { path: 'appeals', name: 'Kháng cáo khóa', icon: Scale },
      { path: 'chat', name: 'Log chat', icon: MessagesSquare },
      { path: 'rooms', name: 'Phòng hoạt động', icon: DoorOpen },
      { path: 'virtual-rooms', name: 'Phòng ảo', icon: Bot, admin: true },
      { path: 'matches', name: 'Trận đấu', icon: Swords }
    ]
  },
  {
    label: 'Nội dung',
    items: [
      { path: 'games', name: 'Trò chơi', icon: Gamepad2, admin: true },
      { path: 'word-sets', name: 'Bộ từ', icon: BookOpen, admin: true },
      { path: 'seasons', name: 'Mùa xếp hạng', icon: Trophy, admin: true },
      { path: 'notices', name: 'Thông báo & bảo trì', icon: Megaphone, admin: true }
    ]
  },
  {
    label: 'Hệ thống',
    items: [
      { path: 'audit', name: 'Nhật ký hoạt động', icon: ClipboardList },
      { path: 'settings', name: 'Cấu hình', icon: Settings, admin: true }
    ]
  }
]
const flatNav = navGroups.flatMap((g) => g.items)
const SHORTCUTS: Record<string, string> = {
  d: 'dashboard',
  u: 'users',
  r: 'reports',
  m: 'matches',
  a: 'audit'
}

export default function AdminLayout() {
  const account = useAppStore((s) => s.account),
    { theme, toggle } = useTheme(),
    navigate = useNavigate(),
    location = useLocation(),
    dialog = useDialog()
  const [open, setOpen] = useState(false),
    [paletteOpen, setPaletteOpen] = useState(false),
    [collapsed, setCollapsed] = useState(
      () => localStorage.getItem('admin-sidebar-collapsed') === 'true'
    ),
    pendingKey = useRef(false),
    pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
  useEffect(() => {
    // The server ended an idle staff session: sign in again, then come back to this page.
    const expired = () => {
      useAppStore.setState({ account: null })
      queryClient.clear()
      navigate('/admin/login?expired=1&next=' + encodeURIComponent(window.location.pathname), { replace: true })
    }
    window.addEventListener(ADMIN_SESSION_EXPIRED, expired)
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED, expired)
  }, [navigate])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((v) => !v)
        return
      }
      if (paletteOpen || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      )
        return
      const key = event.key.toLowerCase()
      if (pendingKey.current) {
        pendingKey.current = false
        if (pendingTimer.current) clearTimeout(pendingTimer.current)
        const path = SHORTCUTS[key]
        if (path) navigate('/admin/' + path)
        return
      }
      if (key === 'g') {
        pendingKey.current = true
        pendingTimer.current = setTimeout(() => {
          pendingKey.current = false
        }, 800)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (pendingTimer.current) clearTimeout(pendingTimer.current)
    }
  }, [navigate, paletteOpen])
  const handleNavClick = (path: string) => (event: MouseEvent) => {
    if (
      !event.metaKey &&
      !event.ctrlKey &&
      location.pathname !== '/admin/' + path &&
      document.querySelector('[data-admin-dirty="true"]')
    ) {
      event.preventDefault()
      void dialog
        .confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và chuyển trang?')
        .then((confirmed) => {
          if (confirmed) {
            setOpen(false)
            navigate('/admin/' + path)
          }
        })
    } else setOpen(false)
  }
  const links = (
    <nav aria-label="Điều hướng quản trị">
      {navGroups.map((group) => {
        const items = group.items.filter((n) => !n.admin || account?.role === 'ADMIN')
        if (!items.length) return null
        return (
          <div className="admin-nav-group" key={group.label}>
            <div className="admin-nav-label">{group.label}</div>
            {items.map((n) => (
              <NavLink
                key={n.path}
                to={'/admin/' + n.path}
                title={n.name}
                onClick={handleNavClick(n.path)}
              >
                <n.icon size={19} />
                <span>{n.name}</span>
              </NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )
  return (
    <div className={`admin-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">
        Bỏ qua tới nội dung quản trị
      </a>
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/admin/dashboard">
          <span className="admin-brand-mark" aria-hidden="true">
            M
          </span>
          <span>
            Multigame<small>CONTROL ROOM</small>
          </span>
        </Link>
        <div className="admin-env-chip" aria-label={isLocal ? 'Môi trường cục bộ' : 'Môi trường production'}>
          <i className="admin-env-dot" aria-hidden="true" />
          <strong>{isLocal ? 'Local' : 'Production'}</strong>
          <span>{isLocal ? '· sẵn sàng' : '· ổn định'}</span>
        </div>
        {links}
        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-user">
            <Avatar name={account?.displayName ?? 'Admin'} src={account?.avatarUrl} />
            <span>
              <strong>{account?.displayName}</strong>
              <small>{account?.role === 'ADMIN' ? 'Quản trị viên' : 'Điều hành viên'}</small>
            </span>
          </div>
          <Link to="/play">
            <ArrowLeft size={18} />
            <span>Về trang chơi</span>
          </Link>
          <button
            onClick={() => {
              setCollapsed(!collapsed)
              localStorage.setItem('admin-sidebar-collapsed', String(!collapsed))
            }}
            aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            <span>Thu gọn</span>
          </button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button
            className="icon-button admin-mobile-menu"
            aria-label="Mở điều hướng quản trị"
            onClick={() => setOpen(true)}
          >
            <Menu size={21} />
          </button>
          <span className="admin-topbar-label">
            <Activity size={15} />
            Quản trị<span className="admin-breadcrumb-separator">/</span>
            <strong>
              {flatNav.find((n) => location.pathname.startsWith('/admin/' + n.path))?.name ??
                'Tổng quan'}
            </strong>
          </span>
          <button
            className="admin-command-trigger"
            type="button"
            aria-label="Mở tìm kiếm và lệnh nhanh"
            onClick={() => setPaletteOpen(true)}
          >
            <Search size={15} />
            <span>Tìm người dùng, trận đấu, hành động…</span>
            <span className="admin-kbd">⌘K</span>
          </button>
          <div className="admin-topbar-account">
            <span className="admin-live-chip">
              <i className="admin-env-dot" aria-hidden="true" />
              {isLocal ? 'Local · sẵn sàng' : 'Production · ổn định'}
            </span>
            <button
              className="icon-button"
              onClick={() => navigate('/admin/reports')}
              aria-label="Mở báo cáo vi phạm"
            >
              <Bell size={18} />
            </button>
            <button className="icon-button" onClick={toggle} aria-label="Đổi giao diện">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Avatar name={account?.displayName ?? 'Admin'} src={account?.avatarUrl} />
            <span>
              <strong>{account?.displayName}</strong>
              <small>{account?.role === 'ADMIN' ? 'Quản trị viên' : 'Điều hành viên'}</small>
            </span>
            <button
              className="icon-button"
              aria-label="Đăng xuất"
              onClick={() => void authService.logout().then(() => navigate('/admin/login'))}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <main className="admin-content" id="main-content">
          <Outlet />
        </main>
      </div>
      <AdminStepUpDialog />
      <AdminCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Modal open={open} onClose={() => setOpen(false)} title="Quản trị Multigame">
        <div className="admin-mobile-nav">
          {links}
          <Link to="/play">Về trang chơi</Link>
        </div>
      </Modal>
    </div>
  )
}
