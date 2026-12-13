import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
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
  ShieldCheck,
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
import { ADMIN_SESSION_EXPIRED } from '../step-up'
import '../../../styles/admin.css'
const nav = [
  { path: 'dashboard', name: 'Tổng quan', icon: LayoutDashboard },
  { path: 'users', name: 'Người dùng', icon: Users },
  { path: 'wallets', name: 'Ví & quà tặng', icon: Wallet, admin: true },
  { path: 'xu-finance', name: 'Tài chính Xu', icon: Coins, admin: true },
  { path: 'topups', name: 'Đơn nạp PayOS', icon: Wallet, admin: true },
  { path: 'skins', name: 'Skin & cửa hàng', icon: Palette, admin: true },
  { path: 'reports', name: 'Báo cáo vi phạm', icon: Flag },
  { path: 'appeals', name: 'Kháng cáo khóa', icon: Scale },
  { path: 'chat', name: 'Log chat', icon: MessagesSquare },
  { path: 'audit', name: 'Nhật ký hoạt động', icon: ClipboardList },
  { path: 'rooms', name: 'Phòng hoạt động', icon: DoorOpen },
  { path: 'matches', name: 'Trận đấu', icon: Swords },
  { path: 'games', name: 'Trò chơi', icon: Gamepad2, admin: true },
  { path: 'word-sets', name: 'Bộ từ', icon: BookOpen, admin: true },
  { path: 'seasons', name: 'Mùa xếp hạng', icon: Trophy, admin: true },
  { path: 'notices', name: 'Thông báo & bảo trì', icon: Megaphone, admin: true },
  { path: 'settings', name: 'Cấu hình', icon: Settings, admin: true }
]
export default function AdminLayout() {
  const account = useAppStore((s) => s.account),
    { theme, toggle } = useTheme(),
    navigate = useNavigate(),
    location = useLocation(),
    dialog = useDialog()
  const [open, setOpen] = useState(false),
    [collapsed, setCollapsed] = useState(
      () => localStorage.getItem('admin-sidebar-collapsed') === 'true'
    )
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
  const links = (
    <nav aria-label="Điều hướng quản trị">
      {nav
        .filter((n) => !n.admin || account?.role === 'ADMIN')
        .map((n) => (
          <NavLink
            key={n.path}
            to={'/admin/' + n.path}
            title={n.name}
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                location.pathname !== '/admin/' + n.path &&
                document.querySelector('[data-admin-dirty="true"]')
              ) {
                event.preventDefault()
                void dialog
                  .confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và chuyển trang?')
                  .then((confirmed) => {
                    if (confirmed) {
                      setOpen(false)
                      navigate('/admin/' + n.path)
                    }
                  })
              } else setOpen(false)
            }}
          >
            <n.icon size={19} />
            <span>{n.name}</span>
          </NavLink>
        ))}
    </nav>
  )
  return (
    <div className={`admin-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">
        Bỏ qua tới nội dung quản trị
      </a>
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/admin/dashboard">
          <ShieldCheck size={26} />
          <span>
            Multigame<small>TRANG QUẢN TRỊ</small>
          </span>
        </Link>
        <div className="admin-nav-label">KHÔNG GIAN QUẢN LÝ</div>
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
              {nav.find((n) => location.pathname.startsWith('/admin/' + n.path))?.name ??
                'Tổng quan'}
            </strong>
          </span>
          <div className="admin-topbar-account">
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
      <Modal open={open} onClose={() => setOpen(false)} title="Quản trị Multigame">
        <div className="admin-mobile-nav">
          {links}
          <Link to="/play">Về trang chơi</Link>
        </div>
      </Modal>
    </div>
  )
}
