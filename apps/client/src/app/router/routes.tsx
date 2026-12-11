import { lazy, Suspense } from 'react'
import { Navigate, useRoutes } from 'react-router-dom'
import { Loading } from '../../components/feedback/Feedback'
import AuthLayout from '../layouts/AuthLayout'
import GameLayout from '../layouts/GameLayout'
import MainLayout from '../layouts/MainLayout'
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
const Admin = lazy(() => import('../../features/admin'))
const Templates = lazy(() => import('../../features/room/components/TemplatesPage'))
export function AppRoutes() {
  const routes = useRoutes([
    {
      element: <MainLayout />,
      children: [
        { index: true, element: <Lobby /> },
        { path: 'lobby', element: <Navigate to="/" replace /> },
        { path: 'games/:game', element: <GameHub /> },
        { path: 'rooms', element: <Rooms /> },
        { path: 'leaderboard', element: <Leaderboard /> },
        { path: 'history', element: <History /> },
        { path: 'notifications', element: <Notifications /> },
        { path: 'templates', element: <Templates /> },
        { element: <GameLayout />, children: [{ path: 'rooms/:code', element: <Room /> }] },
        {
          element: <ProtectedRoute />,
          children: [
            { path: 'friends', element: <Friends /> },
            { path: 'profile', element: <Profile /> }
          ]
        },
        { element: <ProtectedRoute admin />, children: [{ path: 'admin', element: <Admin /> }] }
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
