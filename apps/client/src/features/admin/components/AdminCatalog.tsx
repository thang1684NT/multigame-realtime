import { useEffect, useState } from 'react'
import { platformApi as api } from '../../../services/api'
import { gameLabels } from '../../room/services/room-template.service'
export default function AdminCatalog() {
  const [games, setGames] = useState<string[]>(Object.keys(gameLabels)),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState('')
  useEffect(() => {
    setBusy(true)
    void api<{ config: Array<{ key: string; value: unknown }> }>('/admin/overview')
      .then((data) => {
        const games = data.config.find((item) => item.key === 'enabledGames')?.value
        const blocked = data.config.find((item) => item.key === 'chatBlockedWords')?.value
        if (Array.isArray(games))
          setGames(games.filter((item): item is string => typeof item === 'string'))
        if (Array.isArray(blocked)) setBlocked(blocked.join('\n'))
      })
      .catch((error) => setError(String(error)))
      .finally(() => setBusy(false))
  }, [])
  async function save(path: string, data: unknown, method = 'POST') {
    setBusy(true)
    setError('')
    try {
      await api(path, data, method)
      setNotice('Đã lưu cấu hình.')
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="divider-block">
      <h3>Danh mục game</h3>
      {Object.entries(gameLabels).map(([key, label]) => (
        <label className="check-label" key={key}>
          <input
            type="checkbox"
            checked={games.includes(key)}
            onChange={(event) =>
              setGames((current) =>
                event.target.checked ? [...current, key] : current.filter((value) => value !== key)
              )
            }
          />
          {label}
        </label>
      ))}
      <button
        className="primary"
        disabled={busy}
        onClick={() => void save('/admin/catalog', { games }, 'PATCH')}
      >
        Cập nhật game đang mở
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void save('/admin/words', {
            key: form.get('key'),
            words: String(form.get('words'))
              .split(/\r?\n/)
              .map((word) => word.trim())
              .filter(Boolean)
          })
        }}
      >
        <h3>Bộ từ Pictionary</h3>
        <label htmlFor="word-key">Mã chủ đề (không dấu, dùng gạch dưới)</label>
        <input id="word-key" name="key" pattern="[a-z0-9_]{3,40}" required />
        <label htmlFor="word-list">Mỗi dòng một từ; ít nhất 20 từ không trùng</label>
        <textarea id="word-list" name="words" rows={8} required />
        <button className="primary" disabled={busy}>
          Lưu bộ từ
        </button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          void save('/admin/chat-filter', {
            words: String(data.get('blocked'))
              .split(/\r?\n/)
              .map((word) => word.trim())
              .filter(Boolean)
          })
        }}
      >
        <h3>Bộ lọc chat</h3>
        <label htmlFor="blocked-words">Mỗi dòng một cụm từ cần che</label>
        <textarea
          id="blocked-words"
          name="blocked"
          rows={4}
          value={blocked}
          onChange={(event) => setBlocked(event.target.value)}
        />
        <button className="primary" disabled={busy}>
          Lưu bộ lọc
        </button>
      </form>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </section>
  )
}
