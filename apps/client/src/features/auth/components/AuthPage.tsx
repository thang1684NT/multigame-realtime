import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/Field'
import { useAction } from '../../../hooks/useAction'
import { toast } from '../../../stores/feedback.store'
import { loginSchema, registerSchema } from '../schemas/auth.schema'
import { authService } from '../services/auth.service'
import { BanAppealPanel, type BanInfo } from './BanAppeal'
export default function AuthPage({ register = false }: { register?: boolean }) {
  const { busy, error, setError, run } = useAction(),
    [params] = useSearchParams(),
    navigate = useNavigate(),
    [visible, setVisible] = useState(false),
    [ban, setBan] = useState<{ info: BanInfo; credentials: { login: string; password: string } } | null>(null)
  const destination = params.get('next')
  const next = destination?.startsWith('/') && !destination.startsWith('//') && !destination.includes('\\')
    ? destination : null
  const switchPath = (register ? '/login' : '/register') + (next ? `?next=${encodeURIComponent(next)}` : '')
  return (
    <section className="auth-card">
      <span className="eyebrow">MULTIGAME ACCOUNT</span>
      <h1>{register ? 'Cuộc vui bắt đầu từ đây.' : 'Chào mừng trở lại.'}</h1>
      <p className="muted">
        {register
          ? 'Tạo tài khoản để kết bạn và lưu những ván hay.'
          : 'Đăng nhập để tiếp tục cùng bạn bè.'}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const input = Object.fromEntries(new FormData(event.currentTarget))
          const parsed = (register ? registerSchema : loginSchema).safeParse(input)
          if (!parsed.success) {
            setError(parsed.error.issues[0].message)
            return
          }
          setBan(null)
          void run(async () => {
            let account
            try {
              account = register
                ? await authService.register(registerSchema.parse(input))
                : await authService.login(loginSchema.parse(input))
            } catch (failure) {
              // Banned (with the right password): show the reason and the appeal form.
              const detail = failure as { code?: string; data?: BanInfo }
              if (!register && detail.code === 'ACCOUNT_BANNED' && detail.data) {
                const { login, password } = loginSchema.parse(input)
                setBan({ info: detail.data, credentials: { login, password } })
              }
              throw failure
            }
            authService.apply(account)
            toast(register ? 'Tài khoản đã sẵn sàng!' : 'Đăng nhập thành công.')
            const admin = ['ADMIN', 'MODERATOR'].includes(account.role ?? '')
            navigate(admin ? next?.startsWith('/admin/') ? next : '/admin/dashboard' : next ?? '/')
          })
        }}
      >
        {register ? (
          <>
            <Field id="username" label="Username">
              <Input id="username" name="username" autoComplete="username" required />
            </Field>
            <Field id="email" label="Email">
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </Field>
            <Field id="displayName" label="Tên hiển thị">
              <Input id="displayName" name="displayName" minLength={2} maxLength={24} required />
            </Field>
          </>
        ) : (
          <Field id="login" label="Email hoặc username">
            <Input id="login" name="login" autoComplete="username" required />
          </Field>
        )}
        <Field id="password" label={register ? 'Mật khẩu (ít nhất 10 ký tự)' : 'Mật khẩu'}>
          <Input
            id="password"
            name="password"
            type={visible ? 'text' : 'password'}
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={register ? 10 : 1}
            required
          />
        </Field>
        <label className="check-label">
          <input
            type="checkbox"
            checked={visible}
            onChange={(event) => setVisible(event.target.checked)}
          />
          Hiện mật khẩu
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <Button className="full-width" busy={busy}>
          {register ? 'Tạo tài khoản' : 'Đăng nhập'}
        </Button>
      </form>
      {ban && <BanAppealPanel info={ban.info} credentials={ban.credentials} />}
      <p className="auth-alternative">
        {register ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? '}
        <Link to={switchPath}>{register ? 'Đăng nhập' : 'Đăng ký'}</Link>
      </p>
      <Link className="text-link" to="/">
        Chơi nhanh với phiên khách →
      </Link>
    </section>
  )
}
