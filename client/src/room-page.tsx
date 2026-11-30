import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { gameLabels, roomsApi, visibilityLabels, type Room, type RoomInput } from './rooms-api'

const emptyRoom: RoomInput = { name: '', game: 'CARO', visibility: 'PUBLIC' }
const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' })

function failureMessage(error: unknown) {
  if (error instanceof TypeError) return 'Không kết nối được với máy chủ.'
  return error instanceof Error ? error.message : 'Không thể xử lý yêu cầu.'
}

export default function RoomPage() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [draft, setDraft] = useState(emptyRoom)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [listError, setListError] = useState('')
  const [formError, setFormError] = useState('')
  const [nameError, setNameError] = useState('')
  const [notice, setNotice] = useState('')
  const nameInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    roomsApi.list(controller.signal)
      .then(items => { if (!controller.signal.aborted) setRooms(items) })
      .catch(error => { if (!controller.signal.aborted) setListError(failureMessage(error)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  function refresh() {
    setListError('')
    setLoading(true)
    setReloadKey(current => current + 1)
  }

  function resetForm() {
    setEditingId(null)
    setDraft(emptyRoom)
    setFormError('')
    setNameError('')
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.name.trim()
    setNotice('')
    setFormError('')
    if (name.length < 1 || name.length > 80) {
      setNameError(name ? 'Tên phòng tối đa 80 ký tự.' : 'Nhập tên phòng.')
      nameInput.current?.focus()
      return
    }

    setNameError('')
    setBusy(true)
    try {
      const input = { ...draft, name }
      const saved = editingId ? await roomsApi.update(editingId, input) : await roomsApi.create(input)
      setRooms(current => editingId ? current.map(room => room.id === saved.id ? saved : room) : [saved, ...current])
      setNotice(editingId ? 'Đã cập nhật phòng.' : 'Đã tạo phòng.')
      resetForm()
      nameInput.current?.focus()
    } catch (error) {
      setFormError(failureMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function edit(id: string) {
    setBusy(true)
    setFormError('')
    setNameError('')
    setNotice('')
    try {
      const room = await roomsApi.get(id)
      setEditingId(room.id)
      setDraft({ name: room.name, game: room.game, visibility: room.visibility })
      nameInput.current?.focus()
      nameInput.current?.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      setFormError(failureMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function remove(room: Room) {
    if (!window.confirm('Xóa phòng “' + room.name + '”?')) return
    setBusy(true)
    setFormError('')
    setNotice('')
    try {
      await roomsApi.remove(room.id)
      setRooms(current => current.filter(item => item.id !== room.id))
      if (room.id === editingId) resetForm()
      setNotice('Đã xóa phòng.')
    } catch (error) {
      setFormError(failureMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="masthead">
        <div className="wrap masthead-content">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span className="brand">Multigame</span>
        </div>
      </header>
      <main className="wrap">
        <h1>Phòng chơi</h1>
        <div className="workspace">
          <section className="panel editor" aria-labelledby="editor-heading">
            <h2 id="editor-heading">{editingId ? 'Sửa phòng' : 'Tạo phòng'}</h2>
            <form onSubmit={save} noValidate>
              <label htmlFor="name">Tên phòng</label>
              <input
                id="name"
                ref={nameInput}
                required
                value={draft.name}
                placeholder="Ví dụ: Hội bạn tối thứ Sáu"
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? 'name-error' : undefined}
                onChange={event => {
                  setDraft(current => ({ ...current, name: event.target.value }))
                  setNameError('')
                }}
              />
              {nameError && <p className="field-error" id="name-error" role="alert">{nameError}</p>}

              <label htmlFor="game">Trò chơi</label>
              <select id="game" value={draft.game} onChange={event => {
                setDraft(current => ({ ...current, game: event.target.value as RoomInput['game'] }))
              }}>
                {Object.entries(gameLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>

              <label htmlFor="visibility">Chế độ</label>
              <select id="visibility" value={draft.visibility} aria-describedby="visibility-help" onChange={event => {
                setDraft(current => ({ ...current, visibility: event.target.value as RoomInput['visibility'] }))
              }}>
                {Object.entries(visibilityLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
              <p className="hint" id="visibility-help">Chế độ sẽ được dùng khi triển khai lobby.</p>

              {formError && <p className="field-error" role="alert">{formError}</p>}
              <div className="editor-actions">
                <button className="primary" type="submit" disabled={busy || loading || Boolean(listError)}>
                  {editingId ? 'Lưu thay đổi' : 'Tạo phòng'}
                </button>
                {editingId && <button className="secondary" type="button" onClick={resetForm} disabled={busy}>Hủy</button>}
              </div>
            </form>
            {notice && <p className="notice" role="status">{notice}</p>}
          </section>

          <section className="panel room-list" aria-labelledby="rooms-heading" aria-busy={loading}>
            <div className="list-heading">
              <h2 id="rooms-heading">Danh sách phòng</h2>
              {!loading && !listError && <span className="count">{rooms.length} phòng</span>}
            </div>
            {loading && <p className="empty" role="status">Đang tải phòng…</p>}
            {listError && (
              <div className="empty">
                <p role="alert">{listError}</p>
                <button type="button" className="secondary" onClick={refresh}>Thử lại</button>
              </div>
            )}
            {!loading && !listError && rooms.length === 0 && <p className="empty">Chưa có phòng nào.</p>}
            {!loading && !listError && rooms.length > 0 && (
              <ul className="room-items">
                {rooms.map(room => (
                  <li className="room" key={room.id}>
                    <div className="room-info">
                      <h3>{room.name}</h3>
                      <p>{gameLabels[room.game]} <span aria-hidden="true">·</span> {visibilityLabels[room.visibility]}</p>
                      <time dateTime={room.createdAt}>{dateFormatter.format(new Date(room.createdAt))}</time>
                    </div>
                    <div className="room-actions">
                      <button
                        className="secondary"
                        type="button"
                        disabled={busy}
                        aria-label={'Xem hoặc sửa ' + room.name}
                        onClick={() => void edit(room.id)}
                      >Xem / sửa</button>
                      <button
                        className="danger"
                        type="button"
                        disabled={busy}
                        aria-label={'Xóa ' + room.name}
                        onClick={() => void remove(room)}
                      >Xóa</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  )
}
