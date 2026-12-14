import { lazy, Suspense } from 'react'
import { Navigate, useRoutes } from 'react-router-dom'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import AuthLayout from '../layouts/AuthLayout'
import GameLayout from '../layouts/GameLayout'
import MainLayout from '../layouts/MainLayout'
import AdminLayout from '../layouts/AdminLayout'
import { useAppStore } from '../../stores/app.store'
import ProtectedRoute from './ProtectedRoute'
const Lobby = lazy(() => import('../../features/lobby'))
const GameHub = lazy(() => import('../../features/game-hub'))
const Rooms = lazy(() => import('../../features/rooms'))
const Room = lazy(() => import('../../features/room'))
const Auth = lazy(() => import('../../features/auth'))
const Friends = lazy(() => import('../../features/friendship'))
const Notifications = lazy(() => import('../../features/notification'))
const Profile = lazy(() => import('../../features/profile'))
const Leaderboard = lazy(() => import('../../features/leaderboard'))
const History = lazy(() => import('../../features/game'))
const AdminDashboard = lazy(() => import('../../features/admin/components/AdminDashboard'))
const AdminLogin = lazy(() => import('../../features/admin/components/AdminLogin'))
const AdminUsers = lazy(() => import('../../features/admin/components/AdminUsers'))
const AdminUserDetail = lazy(() => import('../../features/admin/components/AdminUserDetail'))
const AdminWallets = lazy(() => import('../../features/admin/components/AdminWallets'))
const AdminXuFinance = lazy(() => import('../../features/admin/components/AdminXuFinance'))
const AdminVirtualRooms = lazy(() => import('../../features/admin/components/AdminVirtualRooms'))
const AdminAudit = lazy(() => import('../../features/admin/components/AdminAudit'))
const AdminContent = lazy(() => import('../../features/admin/components/AdminContent'))
const AdminSeasons = lazy(() =>
  import('../../features/admin/components/AdminContent').then((m) => ({ default: m.AdminSeasons }))
)
const AdminRooms = lazy(() =>
  import('../../features/admin/components/AdminOperations').then((m) => ({ default: m.AdminRooms }))
)
const AdminMatches = lazy(() =>
  import('../../features/admin/components/AdminOperations').then((m) => ({
    default: m.AdminMatches
  }))
)
const AdminMatchDetail = lazy(() =>
  import('../../features/admin/components/AdminOperations').then((m) => ({
    default: m.AdminMatchDetail
  }))
)
const AdminReports = lazy(() =>
  import('../../features/admin/components/AdminOperations').then((m) => ({
    default: m.AdminReports
  }))
)
const AdminNotices = lazy(() =>
  import('../../features/admin/components/AdminModeration').then((m) => ({ default: m.AdminNotices }))
)
const AdminAppeals = lazy(() =>
  import('../../features/admin/components/AdminModeration').then((m) => ({ default: m.AdminAppeals }))
)
const AdminChatLog = lazy(() =>
  import('../../features/admin/components/AdminModeration').then((m) => ({ default: m.AdminChatLog }))
)
const AdminSkins = lazy(() => import('../../features/admin/components/AdminSkins'))
const AdminTopups = lazy(() => import('../../features/admin/components/AdminTopups'))
const Cosmetics = lazy(() => import('../../features/cosmetics'))
const Wallet = lazy(() => import('../../features/wallet'))
const Templates = lazy(() => import('../../features/room/components/TemplatesPage'))
function Landing() {
  const account = useAppStore((s) => s.account),
    ready = useAppStore((s) => s.sessionReady),
    error = useAppStore((s) => s.connectionError)
  if (!ready && error) return <ErrorState message={error} retry={() => window.location.reload()} />
  if (!ready) return <Loading />
  return ['ADMIN', 'MODERATOR'].includes(account?.role ?? '') ? (
    <Navigate to="/admin/dashboard" replace />
  ) : (
    <Suspense fallback={<Loading />}><Lobby /></Suspense>
  )
}
export function AppRoutes() {
  const routes = useRoutes([
    { path: 'admin/login', element: <AdminLogin /> },
    {
      element: <ProtectedRoute admin />,
      children: [
        {
          path: 'admin',
          element: <AdminLayout />,
          children: [
            { index: true, element: <Navigate to="dashboard" replace /> },
            { path: 'dashboard', element: <AdminDashboard /> },
            { path: 'users', element: <AdminUsers /> },
            { path: 'users/:id', element: <AdminUserDetail /> },
            { path: 'rooms', element: <AdminRooms /> },
            { path: 'matches', element: <AdminMatches /> },
            { path: 'matches/:id', element: <AdminMatchDetail /> },
            { path: 'reports', element: <AdminReports /> },
            { path: 'audit', element: <AdminAudit /> },
            { path: 'appeals', element: <AdminAppeals /> },
            { path: 'chat', element: <AdminChatLog /> },
            {
              element: <ProtectedRoute adminOnly />,
              children: [
                { path: 'virtual-rooms', element: <AdminVirtualRooms /> },
                { path: 'wallets', element: <AdminWallets /> },
                { path: 'xu-finance', element: <AdminXuFinance /> },
            { path: 'topups', element: <AdminTopups /> },
                { path: 'skins', element: <AdminSkins /> },
                { path: 'games', element: <AdminContent key="games" /> },
                { path: 'word-sets', element: <AdminContent key="word-sets" /> },
                { path: 'settings', element: <AdminContent key="settings" /> },
                { path: 'seasons', element: <AdminSeasons /> },
                { path: 'notices', element: <AdminNotices /> }
              ]
            },
            { path: 'catalog', element: <Navigate to="/admin/games" replace /> },
            {
              path: '*',
              element: (
                <div className="admin-section">
                  <h1>Không tìm thấy trang quản trị</h1>
                  <a href="/admin/dashboard">Về tổng quan</a>
                </div>
              )
            }
          ]
        }
      ]
    },
    {
      element: <MainLayout />,
      children: [
        { index: true, element: <Landing /> },
        { path: 'lobby', element: <Lobby /> },
        { path: 'play', element: <Lobby /> },
        { path: 'games/:game', element: <GameHub /> },
        { path: 'rooms', element: <Rooms /> },
        { path: 'leaderboard', element: <Leaderboard /> },
        { path: 'history', element: <History /> },
        { path: 'notifications', element: <Notifications /> },
        { path: 'templates', element: <Templates /> },
        { path: 'shop', element: <Cosmetics /> },
        { path: 'wallet', element: <Wallet /> },
        { element: <GameLayout />, children: [{ path: 'rooms/:code', element: <Room /> }] },
        {
          element: <ProtectedRoute />,
          children: [
            { path: 'friends', element: <Friends /> },
            { path: 'profile', element: <Profile /> }
          ]
        }
      ]
    },
    {
      element: <AuthLayout />,
      children: [
        { path: 'login', element: <Auth /> },
        { path: 'register', element: <Auth register /> }
      ]
    },
    { path: '*', element: <Navigate to="/" replace /> }
  ])
  return <Suspense fallback={<Loading />}>{routes}</Suspense>
}
