import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Plus, Save } from 'lucide-react'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { Modal } from '../../../components/ui/Modal'
import { AdminHeading, dateTime } from './AdminShared'
type Config = { key: string; value: unknown; updatedAt: string }
type Season = { id: string; name: string; startsAt: string; endsAt: string; createdAt: string }
export default function AdminContent() {
  const path = useLocation().pathname,
    wordSets = path.endsWith('word-sets'),
    settings = path.endsWith('settings'),
    query = useApiQuery<Config[]>('admin-config', '/admin/config')
  const action = useAction(),
    [selected, setSelected] = useState(''),
    [words, setWords] = useState(''),
    [blocked, setBlocked] = useState(''),
    [games, setGames] = useState<string[]>(['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI']),
    [dirty, setDirty] = useState(false)
  useEffect(() => {
    if (query.data) {
      const enabled = query.data.find((c) => c.key === 'enabledGames')?.value
      setGames(Array.isArray(enabled) ? (enabled as string[]) : ['CHESS', 'CARO', 'PICTIONARY', 'XIANGQI'])
      const b = query.data.find((c) => c.key === 'chatBlockedWords')?.value
      setBlocked(Array.isArray(b) ? b.join('\n') : '')
    }
  }, [query.data])
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
  const save = (url: string, body: unknown, method = 'POST') =>
    action.run(async () => {
      await platformApi(url, body, method)
      setDirty(false)
      await query.refetch()
      toast('Đã lưu thay đổi.')
    })
  const packs = query.data?.filter((c) => c.key.startsWith('words:')) ?? [],
    parse = (text: string) =>
      text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
  return (
    <>
      <AdminHeading
        title={wordSets ? 'Bộ từ Pictionary' : settings ? 'Cấu hình hệ thống' : 'Trò chơi'}
        description={
          wordSets
            ? 'Quản lý các chủ đề tùy chỉnh và nội dung từ đoán.'
            : settings
              ? 'Cấu hình vận hành có hiệu lực ngay khi lưu.'
              : 'Bật hoặc tắt trò chơi cho các phòng mới.'
        }
      />
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        <section className="surface admin-section admin-content-editor" data-admin-dirty={dirty}>
          {wordSets ? (
            <>
              <div className="admin-section-heading">
                <h2>Chủ đề tùy chỉnh ({packs.length})</h2>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSelected('')
                    setWords('')
                    setDirty(false)
                  }}
                >
                  <Plus size={15} />
                  Chủ đề mới
                </Button>
              </div>
              <div className="admin-pack-list">
                {packs.map((p) => (
                  <button
                    key={p.key}
                    className={selected === p.key.slice(6) ? 'active' : ''}
                    onClick={() => {
                      setSelected(p.key.slice(6))
                      setWords(Array.isArray(p.value) ? p.value.join('\n') : '')
                      setDirty(false)
                    }}
                  >
                    <strong>{p.key.slice(6)}</strong>
                    <small>{Array.isArray(p.value) ? p.value.length : 0} từ</small>
                  </button>
                ))}
              </div>
              <form
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  void save('/admin/words', { key: selected, words: parse(words) })
                }}
              >
                <label>
                  Mã chủ đề
                  <input
                    value={selected}
                    onChange={(e) => {
                      setSelected(e.target.value)
                      setDirty(true)
                    }}
                    pattern="[a-z0-9_]{3,40}"
                    placeholder="chu_de_moi"
                    required
                  />
                </label>
                <label>
                  Danh sách từ
                  <textarea
                    value={words}
                    onChange={(e) => {
                      setWords(e.target.value)
                      setDirty(true)
                    }}
                    rows={12}
                    required
                    placeholder="Mỗi dòng một từ…"
                  />
                </label>
                <p className="hint">
                  {parse(words).length} từ · Từ 20 đến 500 từ, không trùng sau khi bỏ dấu. Bộ từ mặc
                  định được đóng gói cùng ứng dụng; các chủ đề ở đây là bộ tùy chỉnh.
                </p>
                <Button busy={action.busy}>
                  <Save size={15} />
                  Lưu bộ từ
                </Button>
              </form>
            </>
          ) : settings ? (
            <>
              <h2>Bộ lọc chat</h2>
              <p className="hint">
                Các cụm từ sẽ được che trong tin nhắn mới. Không thay đổi lịch sử chat đã lưu.
              </p>
              <form
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  void save('/admin/chat-filter', { words: parse(blocked) })
                }}
              >
                <label>
                  Cụm từ cần lọc
                  <textarea
                    value={blocked}
                    onChange={(e) => {
                      setBlocked(e.target.value)
                      setDirty(true)
                    }}
                    rows={10}
                  />
                </label>
                <p className="hint">Mỗi dòng một cụm từ, tối đa 200 cụm.</p>
                <Button busy={action.busy}>
                  <Save size={15} />
                  Lưu cấu hình
                </Button>
              </form>
              <div className="admin-info">
                Thông tin kết nối, tài khoản admin từ môi trường và khóa dịch vụ được quản lý tại
                máy chủ.
              </div>
            </>
          ) : (
            <>
              <h2>Danh mục trò chơi</h2>
              <p className="hint">
                Thay đổi áp dụng khi tạo phòng mới. Các ván đang diễn ra tiếp tục hoạt động.
              </p>
              <div className="admin-game-toggles">
                {[
                  ['CHESS', 'Cờ vua', 'Đấu trí theo lượt'],
                  ['CARO', 'Caro', 'Xếp hàng thắng cuộc'],
                  ['PICTIONARY', 'Vẽ đoán chữ', 'Vẽ và đoán theo vòng'],
                  ['XIANGQI', 'Cờ tướng', 'Cờ ngửa và cờ úp']
                ].map(([id, name, desc]) => (
                  <label key={id}>
                    <div>
                      <strong>{name}</strong>
                      <small>{desc}</small>
                    </div>
                    <input
                      type="checkbox"
                      checked={games.includes(id)}
                      onChange={(e) => {
                        setGames((a) => (e.target.checked ? [...a, id] : a.filter((v) => v !== id)))
                        setDirty(true)
                      }}
                    />
                  </label>
                ))}
              </div>
              <Button
                busy={action.busy}
                disabled={!games.length}
                onClick={() => void save('/admin/catalog', { games }, 'PATCH')}
              >
                <Save size={15} />
                Lưu danh mục
              </Button>
            </>
          )}
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
        </section>
      )}
    </>
  )
}
export function AdminSeasons() {
  const query = useApiQuery<Season[]>('admin-seasons', '/admin/seasons'),
    action = useAction(),
    [edit, setEdit] = useState<Season | 'new' | null>(null)
  const local = (value: string) => {
    const date = new Date(value)
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  return (
    <>
      <AdminHeading
        title="Mùa xếp hạng"
        description="Quản lý thời gian và các mùa thi đấu. Các mùa không được chồng lấn."
        action={
          <Button onClick={() => setEdit('new')}>
            <Plus size={16} />
            Tạo mùa
          </Button>
        }
      />
      <section className="surface admin-table-panel">
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <ErrorState message={query.error.message} />
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Mùa giải</th>
                  <th>Bắt đầu</th>
                  <th>Kết thúc</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {query.data?.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                    </td>
                    <td>{dateTime(s.startsAt)}</td>
                    <td>{dateTime(s.endsAt)}</td>
                    <td>
                      <span className="admin-status">
                        {new Date(s.endsAt) < new Date()
                          ? 'Đã kết thúc'
                          : new Date(s.startsAt) > new Date()
                            ? 'Sắp diễn ra'
                            : 'Đang diễn ra'}
                      </span>
                    </td>
                    <td>
                      {new Date(s.endsAt) >= new Date() && (
                        <button className="text-link" onClick={() => setEdit(s)}>
                          Chỉnh sửa
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!query.data?.length && <p className="hint padded">Chưa có mùa xếp hạng.</p>}
          </div>
        )}
      </section>
      <Modal
        open={Boolean(edit)}
        onClose={() => !action.busy && setEdit(null)}
        title={edit === 'new' ? 'Tạo mùa xếp hạng' : 'Chỉnh sửa mùa'}
      >
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget)
            void action.run(async () => {
              await platformApi(
                '/admin/seasons' + (edit && edit !== 'new' ? '/' + edit.id : ''),
                {
                  name: d.get('name'),
                  startsAt: new Date(String(d.get('start'))).toISOString(),
                  endsAt: new Date(String(d.get('end'))).toISOString()
                },
                edit === 'new' ? 'POST' : 'PATCH'
              )
              await query.refetch()
              setEdit(null)
              toast('Đã lưu mùa giải.')
            })
          }}
        >
          <label>
            Tên mùa
            <input
              name="name"
              required
              minLength={3}
              maxLength={80}
              defaultValue={edit && edit !== 'new' ? edit.name : ''}
            />
          </label>
          <label>
            Bắt đầu
            <input
              type="datetime-local"
              name="start"
              required
              defaultValue={edit && edit !== 'new' ? local(edit.startsAt) : ''}
            />
          </label>
          <label>
            Kết thúc
            <input
              type="datetime-local"
              name="end"
              required
              defaultValue={edit && edit !== 'new' ? local(edit.endsAt) : ''}
            />
          </label>
          {action.error && (
            <p role="alert" className="field-error">
              {action.error}
            </p>
          )}
          <Button busy={action.busy}>Lưu mùa giải</Button>
        </form>
      </Modal>
    </>
  )
}
