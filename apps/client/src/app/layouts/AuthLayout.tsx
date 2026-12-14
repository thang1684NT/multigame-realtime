import { Link, Outlet } from 'react-router-dom'
import { Logo } from '../../components/common/Logo'
import { useTheme } from '../providers/ThemeProvider'
export default function AuthLayout() {
  const { toggle } = useTheme()
  return (
    <div className="auth-layout">
      <header>
        <Logo />
        <button className="secondary" onClick={toggle}>
          Đổi sáng / tối
        </button>
      </header>
      <main className="auth-main">
        <aside className="auth-art">
          <span className="eyebrow">MỘT VÁN NỮA?</span>
          <h2>
            Chơi cùng nhau.
            <br />
            <em>Vui lâu hơn.</em>
          </h2>
          <p>Mỗi ván cờ là một cuộc gặp.</p>
        </aside>
        <Outlet />
      </main>
      <Link className="auth-back" to="/">
        ← Về khám phá
      </Link>
    </div>
  )
}
