import { ArrowRight, Crown, LogOut, Search, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/Field'
import type { Party } from '../../friendship/hooks/useParty'

type Props = {
  party: Party | null
  loading: boolean
  busy: boolean
  error: string
  isHost: boolean
  connected: boolean
  onRefresh: () => Promise<unknown>
  onCreate: () => Promise<boolean>
  onJoin: (code: string) => Promise<boolean>
  onLeave: () => Promise<boolean>
  onQueue: () => void
}

export function PartyCard({
  party,
  loading,
  busy,
  error,
  isHost,
  connected,
  onRefresh,
  onCreate,
  onJoin,
  onLeave,
  onQueue
}: Props) {
  const [code, setCode] = useState('')
  return (
    <div className="party-card">
      <div className="party-card-lead">
        <span className="party-icon">
          <UsersRound size={22} />
        </span>
        <div>
          <h3>Tổ đội</h3>
          <p className="muted">Gom bạn thành một đội, cả đội cùng vào trận.</p>
        </div>
      </div>
      {loading ? (
        <Loading label="Đang tải tổ đội…" />
      ) : party ? (
        <>
          <div className="party-code-row">
            <span className="tag">Mã tổ đội</span>
            <strong>{party.code}</strong>
            <button className="text-link" type="button" onClick={() => void onRefresh()}>
              Cập nhật
            </button>
          </div>
          <ul className="party-members" aria-label="Thành viên tổ đội">
            {(party.players ?? []).map((player) => (
              <li key={player.id}>
                <Avatar name={player.displayName} />
                <span>{player.displayName}</span>
                {player.id === party.hostId && (
                  <span className="party-host">
                    <Crown size={14} />
                    Đội trưởng
                  </span>
                )}
              </li>
            ))}
            {!party.players?.length && <li className="muted">Đang tải thành viên…</li>}
          </ul>
          {!isHost && (
            <p className="hint">
              Chỉ đội trưởng có thể tìm trận cho cả đội. Nhờ đội trưởng bấm tìm trận nhé.
            </p>
          )}
          <div className="party-actions">
            <Button busy={busy} disabled={!connected || !isHost} onClick={onQueue}>
              <Search size={17} />
              Tìm trận cùng tổ đội
              <ArrowRight size={16} />
            </Button>
            <Link className="btn secondary" to="/friends">
              Mời bạn
            </Link>
            <Button variant="ghost" busy={busy} onClick={() => void onLeave()}>
              <LogOut size={16} />
              Rời tổ đội
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="party-empty-actions">
            <Button busy={busy} disabled={!connected} onClick={() => void onCreate()}>
              <UsersRound size={17} />
              Tạo tổ đội
            </Button>
            <span className="muted">hoặc vào bằng mã</span>
          </div>
          <form
            className="party-join-form"
            onSubmit={(event) => {
              event.preventDefault()
              void onJoin(code)
            }}
          >
            <Field id="party-code" label="Mã tổ đội">
              <div className="party-code-entry">
                <Input
                  id="party-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="Nhập mã 8 ký tự"
                  minLength={8}
                  maxLength={8}
                  autoComplete="off"
                  required
                />
                <Button type="submit" variant="secondary" busy={busy} disabled={!connected}>
                  Vào tổ đội
                </Button>
              </div>
            </Field>
          </form>
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
