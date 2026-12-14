import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { VirtualProfile, VirtualRoomRow } from '@multigame/contracts/admin'
import { Avatar } from '../../../components/common/Avatar'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Modal } from '../../../components/ui/Modal'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { gameLabel } from '../labels'
import { dateTime } from './AdminShared'
import { virtualElos, virtualGames, virtualPath } from './virtualRoomOptions'

const profileIdPattern = /^[a-zA-Z0-9_\x2D]{1,64}$/
type ProfileStats = {
  profileId: string
  wins: number
  draws: number
  losses: number
  total: number
  lastPlayedAt: string | null
}

export function VirtualProfiles({ profiles, rooms, onChange }: {
  profiles: VirtualProfile[]
  rooms: VirtualRoomRow[]
  onChange: (profiles: VirtualProfile[]) => void
}) {
  const dialog = useDialog()
  const avatars = useApiQuery<{ path: string; label: string }[]>('default-avatars', '/avatars/defaults')
  const stats = useApiQuery<ProfileStats[]>('admin-virtual-profile-stats', `${virtualPath}/profile-stats`, profiles.length > 0, 15000)
  const statsById = new Map(stats.data?.map(item => [item.profileId, item]))
  const [editor, setEditor] = useState<VirtualProfile | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  const visible = profiles.filter(item => !filter || item.game === filter)
  const editing = editingId !== null
  const remove = async (item: VirtualProfile) => {
    if (await dialog.confirm(`Xóa hồ sơ AI “${item.name}” khỏi bản nháp?`)) {
      onChange(profiles.filter(profile => profile.id !== item.id))
    }
  }
  return (
    <section className="surface admin-section">
      <div className="admin-section-heading vr-between">
        <div>
          <h2>Hồ sơ AI · {profiles.length}/100</h2>
          <p>Mỗi hồ sơ chỉ dùng được trong một phòng cùng lúc. Chọn “Lưu cấu hình” để áp dụng thay đổi.</p>
        </div>
        <Button disabled={profiles.length >= 100} onClick={() => setEditor({
          id: crypto.randomUUID(), name: '', enabled: true, elo: 1500, game: filter === 'XIANGQI' ? 'XIANGQI' : 'CHESS'
        })}><Plus size={16} />Thêm hồ sơ AI</Button>
      </div>
      <div className="admin-range-tabs vr-games" role="group" aria-label="Lọc hồ sơ AI">
        {['', ...virtualGames].map(key => <button key={key} type="button" aria-pressed={filter === key}
          className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{key ? gameLabel(key) : 'Tất cả'}</button>)}
      </div>
      {!visible.length && <EmptyState title={profiles.length ? 'Không có hồ sơ phù hợp' : 'Chưa có hồ sơ AI'}
        description="Thêm hồ sơ để chọn đối thủ theo tên và Elo khi tạo phòng." />}
      {visible.length > 0 && stats.isPending && <Loading label="Đang tải thống kê AI…" />}
      {visible.length > 0 && stats.error && <ErrorState message="Không thể tải thống kê AI." retry={() => void stats.refetch()} />}
      <div className="vr-profiles">
        {visible.map(profile => {
          const room = rooms.find(item => item.profileId === profile.id)
          const record = statsById.get(profile.id)
          return <article key={profile.id} aria-label={`Hồ sơ ${profile.name}`}>
            <div className="vr-identity">
              <Avatar name={profile.name} src={profile.avatar ? avatars.data?.[profile.avatar - 1]?.path : undefined} />
              <div><strong>{profile.name}</strong>
                <small><code>{profile.id}</code> · {gameLabel(profile.game)} · {profile.elo} Elo{room && ` · Phòng #${room.code}`}</small>
              </div>
            </div>
            {record ? <div className="vr-note">
              <div><strong>{record.total} ván</strong> · {record.wins} thắng · {record.draws} hòa · {record.losses} thua</div>
              {record.lastPlayedAt ? <>Lần chơi gần nhất: <time dateTime={record.lastPlayedAt}>{dateTime(record.lastPlayedAt)}</time></> : 'Chưa chơi ván nào'}
            </div> : stats.data && <small className="vr-note">Thống kê sẽ hiển thị sau khi lưu hồ sơ.</small>}
            <div className="vr-between">
              <label className="vr-check"><input type="checkbox" checked={profile.enabled}
                onChange={e => onChange(profiles.map(item => item.id === profile.id ? { ...item, enabled: e.target.checked } : item))} />
                {profile.enabled ? 'Đang bật' : 'Đã tắt'}<span className="sr-only"> {profile.name}</span>
              </label>
              <div className="admin-inline-actions">
                <Button variant="secondary" aria-label={`Sửa hồ sơ ${profile.name}`} onClick={() => { setError(''); setEditingId(profile.id); setEditor(profile) }}><Pencil size={14} />Sửa</Button>
                <Button variant="danger" aria-label={`Xóa hồ sơ ${profile.name}`} onClick={() => void remove(profile)}><Trash2 size={14} />Xóa</Button>
              </div>
            </div>
          </article>
        })}
      </div>
      {editor && <Modal open title={editing ? 'Sửa hồ sơ AI' : 'Thêm hồ sơ AI'} onClose={() => { setError(''); setEditingId(null); setEditor(null) }}>
        <form className="admin-form" onSubmit={e => {
          e.preventDefault()
          const profile = { ...editor, id: editor.id.trim(), name: editor.name.trim() }
          if (!profileIdPattern.test(profile.id)) {
            setError('Mã hồ sơ chỉ gồm chữ, số, gạch dưới hoặc gạch ngang (tối đa 64 ký tự).')
            return
          }
          if (profiles.some(item => item.id === profile.id && item.id !== editingId)) {
            setError('Mã hồ sơ đã tồn tại trong bản nháp.')
            return
          }
          if (profile.name.length < 2) {
            setError('Tên AI cần từ 2 đến 24 ký tự.')
            return
          }
          onChange(editing ? profiles.map(item => item.id === editingId ? profile : item) : [...profiles, profile])
          if (filter && profile.game !== filter) setFilter('')
          setError('')
          setEditingId(null)
          setEditor(null)
        }}>
          <label>Mã hồ sơ
            <input required minLength={1} maxLength={64} pattern={profileIdPattern.source} value={editor.id}
              disabled={Boolean(rooms.find(room => room.profileId === editor.id))}
              aria-describedby="virtual-profile-id-hint"
              onChange={e => { setError(''); setEditor({ ...editor, id: e.target.value }) }} />
            <small id="virtual-profile-id-hint" className="hint">1–64 ký tự: chữ, số, gạch dưới hoặc gạch ngang. Thống kê gắn với mã hồ sơ. Không đổi mã khi hồ sơ đang được dùng.</small>
          </label>
          <label>Tên AI
            <input required minLength={2} maxLength={24} placeholder="2–24 ký tự" value={editor.name}
              onChange={e => { setError(''); setEditor({ ...editor, name: e.target.value }) }} />
          </label>
          <div className="vr-fields vr-editor">
            <label>Trò chơi
              <select value={editor.game} onChange={e => { setError(''); setEditor({ ...editor, game: e.target.value as VirtualProfile['game'] }) }}>
                {virtualGames.map(game => <option key={game} value={game}>{gameLabel(game)}</option>)}
              </select>
            </label>
            <label>Elo AI
              <select value={editor.elo} onChange={e => { setError(''); setEditor({ ...editor, elo: Number(e.target.value) }) }}>
                {virtualElos.map(elo => <option key={elo} value={elo}>{elo}</option>)}
              </select>
            </label>
          </div>
          <div className="vr-identity">
            <Avatar name={editor.name || 'AI'} src={editor.avatar ? avatars.data?.[editor.avatar - 1]?.path : undefined} />
            <label>Ảnh đại diện
              <select value={editor.avatar ?? ''} onChange={e => { setError(''); setEditor({ ...editor, avatar: Number(e.target.value) || undefined }) }}>
                <option value="">Tự động</option>
                {Array.from({ length: 40 }, (_, i) => <option key={i} value={i + 1}>{i + 1} · {avatars.data?.[i]?.label ?? 'Ảnh mặc định'}</option>)}
              </select>
            </label>
          </div>
          <label className="vr-check"><input type="checkbox" checked={editor.enabled}
            onChange={e => { setError(''); setEditor({ ...editor, enabled: e.target.checked }) }} />Bật hồ sơ</label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="admin-editor-actions">
            <Button type="button" variant="secondary" onClick={() => { setError(''); setEditingId(null); setEditor(null) }}>Hủy</Button>
            <Button type="submit" disabled={editor.id.trim().length < 1 || editor.name.trim().length < 2}>{editing ? 'Cập nhật hồ sơ' : 'Thêm hồ sơ'}</Button>
          </div>
        </form>
      </Modal>}
    </section>
  )
}
