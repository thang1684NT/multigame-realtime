import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ShieldCheck, Moon, Sun } from 'lucide-react'
import { useAppStore } from '../../../stores/app.store'
import { useTheme } from '../../../app/providers/ThemeProvider'
import { useAction } from '../../../hooks/useAction'
import { authService } from '../../auth/services/auth.service'
import { Button } from '../../../components/ui/Button'
import '../../../styles/admin.css'
export default function AdminLogin() {
  const account = useAppStore((s) => s.account),
    { theme, toggle } = useTheme(),
    action = useAction(),
    [params] = useSearchParams(),
    navigate = useNavigate(),
    [visible, setVisible] = useState(false)
  if (account && !account.isGuest && ['ADMIN', 'MODERATOR'].includes(account.role ?? ''))
    return <Navigate to="/admin/dashboard" replace />
  return (
    <div className="admin-shell admin-auth-shell">
      <button className="icon-button admin-auth-theme" aria-label="Đổi giao diện" onClick={toggle}>
        {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
      </button>
      <section className="admin-auth-card">
        <div className="admin-auth-brand">
          <ShieldCheck size={32} />
          <span>
            Multigame<small>ADMIN CONSOLE</small>
          </span>
        </div>
        <h1>Đăng nhập quản trị</h1>
        <p>Truy cập không gian quản lý và vận hành hệ thống.</p>
        {params.get('expired') === '1' && (
          <p className="admin-info" role="status">
            Phiên quản trị đã hết hạn do lâu không hoạt động. Vui lòng đăng nhập lại.
          </p>
        )}
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget)
            void action.run(async () => {
              const user = await authService.login({
                login: String(d.get('login')),
                password: String(d.get('password'))
              })
              if (!['ADMIN', 'MODERATOR'].includes(user.role ?? '')) {
                await authService.logout()
                throw Error('Tài khoản này không có quyền quản trị.')
              }
              authService.apply(user)
              const next = params.get('next')
              navigate(
                next?.startsWith('/admin/') && !next.startsWith('/admin/login')
                  ? next
                  : '/admin/dashboard',
                { replace: true }
              )
            })
          }}
        >
          <label>
            Email hoặc username
            <input name="login" autoComplete="username" required />
          </label>
          <label>
            Mật khẩu
            <input
              name="password"
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="admin-show-password">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
            />
            Hiện mật khẩu
          </label>
          {action.error && (
            <p className="field-error" role="alert">
              {action.error}
            </p>
          )}
          <Button busy={action.busy}>Đăng nhập</Button>
        </form>
        <Link className="admin-auth-back" to="/play">
          ← Về trang người chơi
        </Link>
      </section>
      <small className="admin-auth-footer">
        Dành cho quản trị viên và điều hành viên được cấp quyền.
      </small>
    </div>
  )
}
