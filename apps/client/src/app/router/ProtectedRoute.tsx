import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import { useSession } from '../../features/auth/hooks/useSession'
import { useAppStore } from '../../stores/app.store'
export default function ProtectedRoute({ admin = false, adminOnly = false }: { admin?: boolean; adminOnly?: boolean }) {
  const { account, ready: sessionReady } = useSession(),
    location = useLocation(),
    error = useAppStore(state => state.connectionError)
  if (!admin && !adminOnly && !sessionReady && error)
    return <ErrorState message={error} retry={() => window.location.reload()} />
  if (!sessionReady) return <Loading label="Đang kiểm tra phiên…" />
  if (!account || account.isGuest)
    return <Navigate to={(admin || adminOnly ? '/admin/login?next=' : '/login?next=') + encodeURIComponent(location.pathname + location.search + location.hash)} replace />
  if (admin && !['ADMIN', 'MODERATOR'].includes(account.role ?? ''))
    return <ErrorState message="Bạn không có quyền truy cập khu vực này." />
  if (adminOnly && account.role !== 'ADMIN') return <ErrorState message="Chức năng này chỉ dành cho quản trị viên." />
  return <Outlet />
}
