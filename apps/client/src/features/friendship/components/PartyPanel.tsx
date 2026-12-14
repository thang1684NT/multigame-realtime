import { useState } from 'react'
import { LogOut, PartyPopper, Plus, RefreshCw, Ticket } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { useParty } from '../hooks/useParty'

export default function PartyPanel() {
  const [code, setCode] = useState('')
  const { party, loading, busy, error, refresh, create, join, leave } = useParty()

  return <section className="surface fr-party-card" aria-labelledby="fr-party-title">
    <div className="fr-party-head">
      <PartyPopper size={18} aria-hidden="true" />
      <h3 id="fr-party-title">Party — nhóm tìm trận</h3>
    </div>

    {loading
      ? <p className="fr-party-note" role="status">Đang tải party…</p>
      : party
        ? <>
          <div className="fr-party-code">
            <span>Mã party</span>
            <strong>{party.code}</strong>
          </div>
          {party.players?.length
            ? <div className="fr-party-members">
              {party.players.map((player) => <span className="fr-chip" key={player.id}>{player.displayName}</span>)}
            </div>
            : <p className="fr-party-note">Chưa có thành viên nào khác trong party.</p>}
          <p className="fr-party-note">
            Chủ party chọn Tìm trận nhanh ở sảnh để ghép cả nhóm. Mọi người cần đang online.
          </p>
          <div className="fr-party-actions">
            <Button variant="secondary" busy={busy} onClick={() => void refresh()}>
              <RefreshCw size={15} aria-hidden="true" />Cập nhật
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() => void leave()}
            ><LogOut size={15} aria-hidden="true" />Rời party</Button>
          </div>
        </>
        : <>
          <p className="fr-party-note">Lập nhóm để cả party cùng vào một bàn đấu.</p>
          <Button busy={busy} onClick={() => void create()}>
            <Plus size={16} aria-hidden="true" />Tạo party
          </Button>
          <form
            className="fr-party-form"
            onSubmit={(event) => {
              event.preventDefault()
              void join(code)
            }}
          >
            <label htmlFor="party-code" className="fr-party-note">Mã party (8 ký tự từ 0–9 và A–F)</label>
            <input
              id="party-code"
              className="input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Nhập mã 8 ký tự"
              minLength={8}
              maxLength={8}
              pattern="[0-9a-fA-F]{8}"
              autoComplete="off"
              required
            />
            <Button variant="secondary" busy={busy} disabled={code.trim().length < 8}>
              <Ticket size={15} aria-hidden="true" />Vào party
            </Button>
          </form>
        </>}

    {error && <p role="alert" className="field-error">{error}</p>}
    {error && !party && <Button variant="ghost" busy={busy} onClick={() => void refresh()}>Cập nhật party</Button>}
  </section>
}
