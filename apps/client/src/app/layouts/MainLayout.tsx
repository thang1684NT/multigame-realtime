import { ArrowLeft, Bell, History, Moon, Sun } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AccountMenu } from '../../components/common/AccountMenu'
import { Logo } from '../../components/common/Logo'
import { GAME_META } from '../../constants/games'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAppStore } from '../../stores/app.store'
import { GameHubTabsContext } from '../../features/game-hub/context'
import { HubTabs } from '../../features/game-hub/components/HubTabs'
import { XiangqiHubTabs } from '../../features/xiangqi/XiangqiHubTabs'
import { RoomsMenu } from '../../features/rooms/components/RoomsMenu'
import { RoomDialogs } from '../../features/room/components/RoomDialogs'
import { useTheme } from '../providers/ThemeProvider'
type Notice = { id: string; readAt: string | null }
export default function MainLayout() {
  const location = useLocation(),
    inRoom = location.pathname.startsWith('/rooms/'),
    hubSlug = /^\/games\/([^/]+)/.exec(location.pathname)?.[1],
    hubGame = hubSlug ? Object.values(GAME_META).find((item) => item.slug === hubSlug) : undefined
  const { theme, toggle } = useTheme(),
    account = useAppStore((state) => state.account),
    room = useAppStore((state) => state.room),
    connected = useAppStore((state) => state.connected)
  const notices = useApiQuery<Notice[]>('notifications', '/notifications', Boolean(account), 20000),
    unread = notices.data?.filter((item) => !item.readAt).length ?? 0
  return (
    <div className={`site-shell ${inRoom ? 'game-shell' : ''} ${hubSlug === 'chess' ? 'chess-hub-shell' : ''} ${hubSlug === 'xiangqi' ? 'xq-hub-shell' : ''} ${hubSlug === 'xiangqi' || (inRoom && room?.game === 'XIANGQI') ? 'xq-shell' : ''}`}>
      <a className="skip-link" href="#main-content">
        Bỏ qua tới nội dung chính
      </a>
      <header className={`main-header ${hubGame ? 'game-hub-header' : ''}`}>
        {hubGame ? (
          <Link className="game-hub-back" to="/" aria-label="Về sảnh chơi">
            <ArrowLeft size={17} />
            <span>Sảnh chơi</span>
          </Link>
        ) : (
          <Logo />
        )}
        {inRoom && (
          <div className="game-header-navigation">
            <Link to="/">
              <ArrowLeft size={13} />
              Sảnh chơi
            </Link>
            <span>Phòng #{room?.code ?? '······'}</span>
          </div>
        )}
        {hubGame ? (
          hubSlug === 'xiangqi' ? <XiangqiHubTabs /> : <HubTabs />
        ) : (
          <nav className="main-nav" aria-label="Điều hướng chính">
            <NavLink to="/" end>
              Khám phá
            </NavLink>
            <RoomsMenu />
            <NavLink to="/friends">Bạn bè</NavLink>
            <NavLink to="/leaderboard">Xếp hạng</NavLink>
          </nav>
        )}
        <div className="header-tools">
          <button
            className="theme-switch"
            type="button"
            onClick={toggle}
            aria-label={
              theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
            }
            title="Đổi giao diện"
          >
            <Sun size={17} className={theme === 'light' ? 'selected' : ''} />
            <Moon size={17} className={theme === 'dark' ? 'selected' : ''} />
          </button>
          <Link
            className="icon-button notification-link"
            to="/notifications"
            aria-label={`Thông báo${unread ? ` (${unread} chưa đọc)` : ''}`}
          >
            <Bell size={21} />
            {unread > 0 && <i />}
          </Link>
          <AccountMenu />
        </div>
      </header>
      <main id="main-content" className="main-content">
        {!connected && (
          <div className="connection-banner" role="status">
            <span className="pulse-dot" />
            {room ? 'Đang kết nối lại — phòng được giữ chỗ 60 giây.' : 'Đang kết nối máy chủ…'}
          </div>
        )}
        <GameHubTabsContext.Provider value={Boolean(hubGame)}>
          <Outlet />
        </GameHubTabsContext.Provider>
      </main>
      <RoomDialogs />
      <footer className="site-footer">
        <span>Chơi hay. Kết nối thật.</span>
        <Link to="/history">
          Lịch sử trận <History size={13} />
        </Link>
      </footer>
    </div>
  )
}
