import { useEffect, useState } from 'react'
import { LogOut, PartyPopper, Plus, RefreshCw, Ticket } from 'lucide-react'
import { platformApi as api } from '../../../services/api'
import { Button } from '../../../components/ui/Button'

type Party = { code: string; hostId: string; players?: Array<{ id: string; displayName: string }> }

export default function PartyPanel() {
  const [party, setParty] = useState<Party | null>(null),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true)

  async function refresh() {
    const value = await api<Party | null>('/parties/mine')
    setParty(value)
    if (value) sessionStorage.setItem('multigame-party-code', value.code)
    else sessionStorage.removeItem('multigame-party-code')
  }

  useEffect(() => {
    void refresh()
      .catch(() => setError('Không tải được thông tin party.'))
      .finally(() => setLoading(false))
  }, [])

  async function act(path: string, method = 'POST') {
    setBusy(true)
    setError('')
    try {
      await api(path, {}, method)
      await refresh()
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy(false)
    }
  }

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
              onClick={() => void act('/parties/' + party.code, 'DELETE')}
            ><LogOut size={15} aria-hidden="true" />Rời party</Button>
          </div>
        </>
        : <>
          <p className="fr-party-note">Lập nhóm để cả party cùng vào một bàn đấu.</p>
          <Button busy={busy} onClick={() => void act('/parties')}>
            <Plus size={16} aria-hidden="true" />Tạo party
          </Button>
          <form
            className="fr-party-form"
            onSubmit={(event) => {
              event.preventDefault()
              void act('/parties/' + code.trim().toUpperCase() + '/join')
            }}
          >
            <label htmlFor="party-code" className="sr-only">Mã party</label>
            <input
              id="party-code"
              className="input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Nhập mã 8 ký tự"
              minLength={8}
              maxLength={8}
              autoComplete="off"
              required
            />
            <Button variant="secondary" busy={busy} disabled={code.trim().length < 8}>
              <Ticket size={15} aria-hidden="true" />Vào party
            </Button>
          </form>
        </>}

    {error && <p role="alert" className="field-error">{error}</p>}
  </section>
}
