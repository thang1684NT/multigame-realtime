import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'

export type BanInfo = {
  bannedUntil: string
  reason: string | null
  appeal: { status: 'PENDING' | 'ACCEPTED' | 'REJECTED'; note: string | null } | null
  appealsAvailable: boolean
}
const statusText = {
  PENDING: 'Kháng cáo của bạn đang chờ quản trị viên xem xét.',
  ACCEPTED: 'Kháng cáo đã được chấp nhận.',
  REJECTED: 'Kháng cáo đã bị từ chối.'
}

/**
 * Shown after a correct password on a banned account: the ban reason and the one appeal allowed for this ban.
 * The credentials prove ownership again on submit; they are held only in memory and never rendered.
 */
export function BanAppealPanel({ info, credentials }: { info: BanInfo; credentials: { login: string; password: string } }) {
  const action = useAction(),
    [sent, setSent] = useState(false),
    [text, setText] = useState('')
  const appeal = sent ? { status: 'PENDING' as const, note: null } : info.appeal
  return (
    <section className="ban-appeal" aria-labelledby="ban-appeal-heading">
      <h2 id="ban-appeal-heading">Tài khoản đang bị khóa</h2>
      <p>
        Khóa đến <strong>{new Date(info.bannedUntil).toLocaleString('vi-VN')}</strong>.
        {info.reason && <> Lý do: {info.reason}</>}
      </p>
      {appeal ? (
        <p className="admin-info" role="status">
          {statusText[appeal.status]}
          {appeal.note && ' Ghi chú: ' + appeal.note}
        </p>
      ) : !info.appealsAvailable ? (
        <p className="muted">Hiện chưa nhận kháng cáo. Vui lòng thử lại sau.</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void action.run(async () => {
              await platformApi('/auth/appeal', { ...credentials, text: text.trim() })
              setSent(true)
            })
          }}
        >
          <label htmlFor="ban-appeal-text">Gửi kháng cáo (một lần cho lần khóa này)</label>
          <textarea
            id="ban-appeal-text"
            required
            minLength={20}
            maxLength={1000}
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Giải thích vì sao bạn cho rằng việc khóa là nhầm lẫn (ít nhất 20 ký tự)."
          />
          {action.error && (
            <p className="field-error" role="alert">
              {action.error}
            </p>
          )}
          <Button busy={action.busy} disabled={text.trim().length < 20}>
            Gửi kháng cáo
          </Button>
        </form>
      )}
    </section>
  )
}
