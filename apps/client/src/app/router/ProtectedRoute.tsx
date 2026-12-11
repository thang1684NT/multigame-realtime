import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import { useSession } from '../../features/auth/hooks/useSession'
export default function ProtectedRoute({ admin = false }: { admin?: boolean }) {
  const { account, ready: sessionReady } = useSession(),
    location = useLocation()
  if (!sessionReady) return <Loading label="Đang kiểm tra phiên…" />
  if (!account || account.isGuest)
    return <Navigate to={'/login?next=' + encodeURIComponent(location.pathname)} replace />
  if (admin && !['ADMIN', 'MODERATOR'].includes(account.role ?? ''))
    return <ErrorState message="Bạn không có quyền truy cập khu vực này." />
  return <Outlet />
}
