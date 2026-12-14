import { Bell, History, Moon, Sun } from 'lucide-react'
import { GameBackButton, useGameNavigationTrail } from '../../components/common/GameBackButton'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AccountMenu } from '../../components/common/AccountMenu'
import { Logo } from '../../components/common/Logo'
import { PlatformNotices } from '../../components/common/PlatformNotices'
import { GAME_META } from '../../constants/games'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAppStore } from '../../stores/app.store'
import { GameHubTabsContext } from '../../features/game-hub/context'
import { HubTabs } from '../../features/game-hub/components/HubTabs'
import { XiangqiHubTabs } from '../../features/xiangqi/XiangqiHubTabs'
import { RoomDialogs } from '../../features/room/components/RoomDialogs'
import { HeaderWalletChips } from '../../features/xu/components/HeaderWalletChips'
import { RoomStakeChip } from '../../features/xu/components/XuBetInfo'
import { useTheme } from '../providers/ThemeProvider'
type Notice = { id: string; readAt: string | null }
export default function MainLayout() {
  useGameNavigationTrail()
  const location = useLocation(),
    inRoom = location.pathname.startsWith('/rooms/'),
    hubSlug = /^\/games\/([^/]+)/.exec(location.pathname)?.[1],
    hubGame = hubSlug ? Object.values(GAME_META).find((item) => item.slug === hubSlug) : undefined
  const { theme, toggle } = useTheme(),
    account = useAppStore((state) => state.account),
    room = useAppStore((state) => state.room),
    connected = useAppStore((state) => state.connected),
    retryConnection = useAppStore((state) => state.sessionReady ? state.retryConnection : null),
    sessionFailed = useAppStore((state) => !state.sessionReady && Boolean(state.connectionError)),
    openRoomCount = useAppStore((state) => state.rooms.filter((item) => item.mode !== 'RANKED').length)
  const notices = useApiQuery<Notice[]>('notifications', '/notifications', Boolean(account), 20000),
    unread = notices.data?.filter((item) => !item.readAt).length ?? 0
  return (
    <div className={`site-shell ${inRoom ? 'game-shell' : ''} ${hubSlug === 'chess' ? 'chess-hub-shell' : ''} ${inRoom && room?.game === 'CHESS' ? 'chess-room-shell' : ''} ${hubSlug === 'xiangqi' ? 'xq-hub-shell' : ''} ${hubSlug === 'mot' ? 'uno-hub-shell' : ''} ${inRoom && room?.game === 'UNO' ? 'uno-room-shell' : ''} ${hubSlug === 'xiangqi' || (inRoom && room?.game === 'XIANGQI') ? 'xq-shell' : ''} ${hubSlug === 'meo-no' || (inRoom && room?.game === 'MEONO') ? 'mn-shell' : ''}`}>
      <a className="skip-link" href="#main-content">
        Bỏ qua tới nội dung chính
      </a>
      <header className={`main-header ${hubGame ? 'game-hub-header' : ''}`}>
        {hubGame ? (
          <GameBackButton />
        ) : inRoom ? <GameBackButton roomCode={room?.code ?? location.pathname.split('/')[2]?.toUpperCase()} /> : location.pathname !== '/' ? <GameBackButton /> : <Logo />}
        {inRoom && (
          <div className="game-header-navigation">
            <span>Phòng #{room?.code ?? '······'}</span>
            {room && <RoomStakeChip room={room} />}
          </div>
        )}
        {hubGame ? (
          hubSlug === 'meo-no' ? <Link className="mn-history" to="/history?game=MEONO" aria-label="Lịch sử Mèo Nổ"><History size={17} /><span>Lịch sử Mèo Nổ</span></Link> : hubSlug === 'xiangqi' ? <XiangqiHubTabs /> : <HubTabs />
        ) : (
          <nav className="main-nav" aria-label="Điều hướng chính">
            <NavLink to="/" end>
              Khám phá
            </NavLink>
            <NavLink to="/rooms">
              Phòng
              {openRoomCount > 0 && <span className="nav-count">{openRoomCount}</span>}
            </NavLink>
            <NavLink to="/friends">Bạn bè</NavLink>
            <NavLink to="/leaderboard">Xếp hạng</NavLink>
          </nav>
        )}
        <div className="header-tools">
          <HeaderWalletChips />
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
        <PlatformNotices />
        {!connected && !sessionFailed && (
          <div className="connection-banner" role="status">
            <span className="pulse-dot" />
            <span>{inRoom && room ? 'Đang kết nối lại. Phòng giữ chỗ tối đa 60 giây.' : 'Đang kết nối máy chủ…'}</span>
            {retryConnection && <button type="button" className="text-link" onClick={retryConnection}>Kết nối lại</button>}
          </div>
        )}
        <GameHubTabsContext.Provider value={Boolean(hubGame)}>
          <Outlet />
        </GameHubTabsContext.Provider>
      </main>
      <RoomDialogs />
    </div>
  )
}
