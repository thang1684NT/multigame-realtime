import { useEffect, useState } from 'react'
import { platformApi as api } from '../../../services/api'
type Party = { code: string; hostId: string; players?: Array<{ id: string; displayName: string }> }
export default function PartyPanel() {
  const [party, setParty] = useState<Party | null>(null),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function refresh() {
    const value = await api<Party | null>('/parties/mine')
    setParty(value)
    if (value) sessionStorage.setItem('multigame-party-code', value.code)
    else sessionStorage.removeItem('multigame-party-code')
  }
  useEffect(() => {
    void refresh().catch(() => {})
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
  return (
    <section className="divider-block">
      <h3>Party — nhóm tìm trận</h3>
      {party ? (
        <>
          <p>
            Mã party: <strong>{party.code}</strong>
          </p>
          <p>{party.players?.map((player) => player.displayName).join(' · ')}</p>
          <p className="hint">
            Chủ party chọn Tìm trận nhanh ở sảnh để ghép cả nhóm. Mọi người cần đang online.
          </p>
          <div className="editor-actions">
            <button className="secondary" disabled={busy} onClick={() => void refresh()}>
              Cập nhật thành viên
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => void act('/parties/' + party.code, 'DELETE')}
            >
              Rời party
            </button>
          </div>
        </>
      ) : (
        <>
          <button className="primary" disabled={busy} onClick={() => void act('/parties')}>
            Tạo party
          </button>
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault()
              void act('/parties/' + code.trim().toUpperCase() + '/join')
            }}
          >
            <label htmlFor="party-code" className="sr-only">
              Mã party
            </label>
            <input
              id="party-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Nhập mã party 8 ký tự"
              minLength={8}
              maxLength={8}
              required
            />
            <button className="secondary" disabled={busy}>
              Vào party
            </button>
          </form>
        </>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </section>
  )
}
