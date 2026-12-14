import { useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { platformApi } from '../../../services/api'
import { registerStepUpHandler } from '../step-up'

/** Password re-entry dialog for sensitive admin actions; valid for 5 minutes on this session. */
export function AdminStepUpDialog() {
  const [open, setOpen] = useState(false),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  useEffect(() => {
    registerStepUpHandler(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve
          setPassword('')
          setError('')
          setOpen(true)
        })
    )
    return () => {
      registerStepUpHandler(null)
      resolver.current?.(false)
    }
  }, [])
  const finish = (ok: boolean) => {
    setOpen(false)
    setPassword('')
    resolver.current?.(ok)
    resolver.current = null
  }
  return (
    <Modal open={open} title="Xác nhận bằng mật khẩu" onClose={() => finish(false)}>
      <form
        className="admin-step-up"
        onSubmit={(event) => {
          event.preventDefault()
          if (!password) return setError('Nhập mật khẩu của bạn.')
          setBusy(true)
          setError('')
          platformApi('/admin/step-up', { password })
            .then(() => finish(true))
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false))
        }}
      >
        <p>
          <ShieldCheck size={18} aria-hidden="true" /> Thao tác này nhạy cảm. Nhập lại mật khẩu tài khoản quản trị để
          tiếp tục (có hiệu lực 5 phút).
        </p>
        <label htmlFor="admin-step-up-password">Mật khẩu</label>
        <input
          id="admin-step-up-password"
          type="password"
          autoComplete="current-password"
          autoFocus
          maxLength={200}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={() => finish(false)}>
            Hủy
          </Button>
          <Button type="submit" busy={busy}>
            Xác nhận
          </Button>
        </div>
      </form>
    </Modal>
  )
}
