import { useState } from 'react'
import type { VirtualDashboard, VirtualGame, VirtualRoomInput, VirtualRoomRow } from '@multigame/contracts/admin'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { gameLabel } from '../labels'
import { clockLabel, stakeLabel, virtualClocks, virtualElos, virtualGames, virtualPath } from './virtualRoomOptions'

export type RoomEditorState = { mode: 'create' } | { mode: 'edit' | 'copy'; room: VirtualRoomRow }

export function VirtualRoomEditor({ editor, data, close, refresh }: {
  editor: RoomEditorState
  data: VirtualDashboard
  close: () => void
  refresh: () => Promise<void>
}) {
  const action = useAction()
  const source = editor.mode === 'create' ? undefined : editor.room
  const editing = editor.mode === 'edit'
  const [game, setGame] = useState<VirtualGame>(source?.game ?? 'CHESS')
  const [exhibition, setExhibition] = useState(source?.botVsBot ?? false)
  const [profileId, setProfileId] = useState(editing ? source?.profileId ?? '' : '')
  const [count, setCount] = useState('1')
  const settings = data.config.games[game]
  const profiles = data.config.profiles.filter(profile => profile.game === game && profile.enabled)
  const occupied = new Set(data.rooms.filter(room => !editing || room.id !== source?.id).map(room => room.profileId))
  const profile = profiles.find(item => item.id === profileId)
  const unavailable = profileId && (!profile || occupied.has(profileId))
  const locked = editing && !data.rooms.find(room => room.id === source?.id)?.editable
  const gameSlots = settings.limit - data.rooms.filter(room => room.game === game).length
  const remaining = Math.max(0, Math.min(gameSlots, data.virtualCapacity - data.totalRooms))
  const maxCount = Math.min(profileId ? 1 : 10, remaining)
  const availableFor = (nextGame: VirtualGame) => Math.max(0, Math.min(
    data.config.games[nextGame].limit - data.rooms.filter(room => room.game === nextGame).length,
    data.virtualCapacity - data.totalRooms
  ))
  const stakes = [0, ...data.presets]
  const title = editing ? `Sửa phòng #${source?.code}` : source ? `Sao chép phòng #${source.code}` : 'Tạo phòng ảo'

  async function submit(form: FormData) {
    const name = String(form.get('name')).trim()
    if (name && name.length < 2) return action.setError('Tên phòng cần ít nhất 2 ký tự.')
    const input: VirtualRoomInput = {
      game, name: name || undefined, botVsBot: exhibition,
      variant: (form.get('variant') || undefined) as VirtualRoomInput['variant'],
      clock: (form.get('clock') || undefined) as VirtualRoomInput['clock'],
      minutes: form.get('minutes') ? Number(form.get('minutes')) : undefined,
      xuStake: exhibition ? 0 : form.get('stake') ? Number(form.get('stake')) : undefined,
      profileId: profileId || undefined,
      elo: !profileId && form.get('elo') ? Number(form.get('elo')) : undefined,
      allowSpectators: form.has('spectators')
    }
    await action.run(async () => {
      if (editor.mode === 'edit') {
        await platformApi(`${virtualPath}/${encodeURIComponent(editor.room.code)}`, { ...input, id: editor.room.id }, 'PATCH')
        toast('Đã cập nhật phòng ảo.')
      } else {
        await platformApi(virtualPath, { ...input, count: Number(count) })
        toast(`Đã tạo ${count} phòng ảo.`)
      }
      await refresh()
      close()
    })
  }

  return (
    <Modal open wide title={title} onClose={() => { if (!action.busy) close() }}
      description={editing ? `Phòng ${source?.manual ? 'thủ công' : 'tự động'} giữ nguyên nguồn tạo và loại phòng.`
        : 'Phòng thủ công tính vào giới hạn trò chơi và độc lập với mục tiêu tự động.'}>
      <form className="admin-form" onSubmit={e => { e.preventDefault(); void submit(new FormData(e.currentTarget)) }}>
        <fieldset className="vr-fields vr-editor" disabled={action.busy}>
          <label>Trò chơi
            <select value={game} disabled={editing} onChange={e => {
              const nextGame = e.target.value as VirtualGame
              const nextMax = Math.min(10, availableFor(nextGame))
              setGame(nextGame)
              setProfileId('')
              setCount(current => current ? String(Math.min(Number(current), Math.max(1, nextMax))) : current)
            }}>
              {virtualGames.map(value => <option key={value} value={value}>{gameLabel(value)}</option>)}
            </select>
          </label>
          <label>Loại phòng
            <select value={exhibition ? 'exhibition' : 'waiting'} disabled={editing} onChange={e => setExhibition(e.target.value === 'exhibition')}>
              <option value="waiting">Người đấu AI</option><option value="exhibition">AI đấu AI</option>
            </select>
          </label>
          <label>Tên phòng
            <input name="name" defaultValue={source?.name} minLength={2} maxLength={50} placeholder="Tự đặt tên ngẫu nhiên" />
          </label>
          {!editing && <label>Số lượng phòng
            <input type="number" min={1} max={maxCount || 1} required value={count} disabled={!!profileId || !maxCount}
              onChange={e => {
                const value = e.target.value
                setCount(value === '' ? '' : String(Math.max(1, Math.min(maxCount, Number(value)))))
              }} />
          </label>}
          <label>Đồng hồ
            <select name="clock" defaultValue={source?.clock ?? ''}>
              <option value="">Ngẫu nhiên</option>
              {virtualClocks.map(value => <option key={value} value={value}>{clockLabel(value)}</option>)}
            </select>
          </label>
          {game === 'XIANGQI' && <label>Biến thể
            <select name="variant" defaultValue={source?.variant ?? ''}>
              <option value="">Ngẫu nhiên</option><option value="OPEN">Cờ ngửa</option><option value="HIDDEN">Cờ úp</option>
            </select>
          </label>}
          <label>Thời hạn phòng (phút)
            <input name="minutes" type="number" min={5} max={240} placeholder={`Ngẫu nhiên · ${settings.minMinutes}–${settings.maxMinutes}`} />
          </label>
          <label>Mức Xu
            <select name="stake" key={String(exhibition)} disabled={exhibition}
              defaultValue={exhibition ? 0 : source && stakes.includes(source.xuStake) ? source.xuStake : ''}>
              <option value="">Ngẫu nhiên</option>
              {stakes.map(value => <option key={value} value={value}>{stakeLabel(value)}</option>)}
            </select>
          </label>
          <label>Hồ sơ AI
            <select value={profileId} onChange={e => { setProfileId(e.target.value); if (e.target.value) setCount('1') }}>
              <option value="">Tự động</option>
              {profileId && !profile && <option value={profileId} disabled>Hồ sơ không khả dụng</option>}
              {profiles.map(item => <option key={item.id} value={item.id} disabled={occupied.has(item.id)}>
                {item.name} · {item.elo} Elo{occupied.has(item.id) ? ' · Đang dùng' : ''}
              </option>)}
            </select>
          </label>
          <label>Elo AI
            <select name="elo" key={profileId} disabled={!!profileId} defaultValue={profile?.elo ?? source?.elo ?? ''}>
              <option value="">Ngẫu nhiên</option>
              {virtualElos.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="vr-check"><input type="checkbox" name="spectators" key={game}
            defaultChecked={source?.allowSpectators ?? settings.allowSpectators} />Cho phép khán giả</label>
        </fieldset>
        <div className="vr-note">
          Các lựa chọn ngẫu nhiên dùng trọng số đã lưu cho {gameLabel(game)}. Thời hạn từ 5 đến 240 phút.
          {!editing && ` Còn ${remaining} chỗ trong sức chứa phòng ảo (${data.virtualCapacity}); giới hạn toàn hệ thống là ${data.capacity}. Mỗi lần tạo tối đa ${maxCount} phòng${profileId ? ' khi chọn hồ sơ AI' : ''}.`}
          {editor.mode === 'copy' && ' Bản sao dùng AI mới.'}
        </div>
        {(locked || unavailable || action.error) && <div role="alert" className="field-error">
          {locked ? 'Phòng không còn cho phép chỉnh sửa.' : unavailable ? 'Hãy chọn hồ sơ AI còn trống.' : action.error}
        </div>}
        <div className="admin-editor-actions">
          <Button type="button" variant="secondary" disabled={action.busy} onClick={close}>Hủy</Button>
          <Button type="submit" busy={action.busy} disabled={locked || !!unavailable || (!editing && !maxCount)}>{editing ? 'Lưu thay đổi' : 'Tạo phòng'}</Button>
        </div>
      </form>
    </Modal>
  )
}
