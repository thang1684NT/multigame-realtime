import { useState } from 'react'
import { Copy, Eye, Pencil, Power, Search } from 'lucide-react'
import type { VirtualRoomRow } from '@multigame/contracts/admin'
import { EmptyState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useDialog } from '../../../components/ui/DialogProvider'
import { useAction } from '../../../hooks/useAction'
import { platformApi } from '../../../services/api'
import { toast } from '../../../stores/feedback.store'
import { gameLabel, roomStatusLabel } from '../labels'
import { Pagination } from './AdminShared'
import type { RoomEditorState } from './VirtualRoomEditor'
import { clockLabel, stakeLabel, virtualGames, virtualPath } from './virtualRoomOptions'

const pageSize = 12
const maxSelection = 80
const initialFilters = { q: '', game: '', status: '', type: '', source: '' }

export function VirtualRoomList({ rooms, openEditor, refresh }: {
  rooms: VirtualRoomRow[]
  openEditor: (editor: RoomEditorState) => void
  refresh: () => Promise<void>
}) {
  const action = useAction()
  const dialog = useDialog()
  const [filters, setFilters] = useState(initialFilters)
  const [selected, setSelected] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const filter = (patch: Partial<typeof initialFilters>) => {
    setFilters({ ...filters, ...patch })
    setPage(1)
    setSelected([])
  }
  const { q, game, status, type, source } = filters
  const needle = q.trim().toLocaleLowerCase('vi')
  const filtered = rooms.filter(room =>
    (!game || room.game === game) &&
    (!status || status === (room.retiring ? 'RETIRING' : room.status)) &&
    (!type || room.botVsBot === (type === 'exhibition')) &&
    (!source || room.manual === (source === 'manual')) &&
    `#${room.code} ${room.name} ${room.nickname}`.toLocaleLowerCase('vi').includes(needle)
  )
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const available = filtered.filter(room => !room.retiring)
  const chosen = available.filter(room => selected.includes(room.id))
  const selectionBatch = available.slice(0, maxSelection)
  const allSelected = selectionBatch.length > 0 && selectionBatch.every(room => selected.includes(room.id))

  async function retire(batch: VirtualRoomRow[]) {
    const subject = batch.length === 1 ? `phòng #${batch[0].code}` : `${batch.length} phòng đã chọn`
    const auto = batch.some(room => !room.manual) ? ' Hệ thống có thể tạo phòng mới để đạt mục tiêu tự động.' : ''
    if (!await dialog.confirm(`Đóng ${subject}? Máy chủ sẽ chờ đến khi có thể đóng an toàn.${auto}`)) return
    await action.run(async () => {
      await platformApi(`${virtualPath}/retire`, { rooms: batch.map(({ code, id }) => ({ code, id })) })
      setSelected([])
      toast(`Đã gửi yêu cầu đóng ${batch.length} phòng.`)
      await refresh()
    })
  }

  return (
    <>
      <div className="vr-fields vr-filters">
        <label>Tìm phòng
          <span className="admin-search"><Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Mã, tên phòng hoặc AI…" value={q} onChange={e => filter({ q: e.target.value })} />
          </span>
        </label>
        <label>Trò chơi
          <select value={game} onChange={e => filter({ game: e.target.value })}>
            <option value="">Tất cả trò chơi</option>
            {virtualGames.map(key => <option key={key} value={key}>{gameLabel(key)}</option>)}
          </select>
        </label>
        <label>Trạng thái
          <select value={status} onChange={e => filter({ status: e.target.value })}>
            <option value="">Tất cả</option><option value="WAITING">Đang chờ</option>
            <option value="PLAYING">Đang chơi</option><option value="FINISHED">Đã kết thúc</option><option value="RETIRING">Đang đóng</option>
          </select>
        </label>
        <label>Loại phòng
          <select value={type} onChange={e => filter({ type: e.target.value })}>
            <option value="">Tất cả</option><option value="waiting">Người đấu AI</option><option value="exhibition">AI đấu AI</option>
          </select>
        </label>
        <label>Nguồn tạo
          <select value={source} onChange={e => filter({ source: e.target.value })}>
            <option value="">Tất cả</option><option value="manual">Thủ công</option><option value="auto">Tự động</option>
          </select>
        </label>
      </div>
      <section className="surface vr-list" aria-label="Danh sách phòng ảo">
        <div className="vr-between vr-bulk">
          <label className="vr-check">
            <input type="checkbox" disabled={!available.length || action.busy} checked={allSelected}
              ref={input => { if (input) input.indeterminate = !allSelected && chosen.length > 0 }}
            onChange={e => setSelected(e.target.checked ? selectionBatch.map(room => room.id) : [])} />
            {available.length > maxSelection ? 'Chọn 80 phòng đầu' : 'Chọn tất cả'} · {filtered.length} kết quả
          </label>
          <div className="admin-inline-actions">
            {Object.values(filters).some(Boolean) && <Button variant="ghost" onClick={() => filter(initialFilters)}>Xóa bộ lọc</Button>}
            {chosen.length > 0 && <Button variant="danger" busy={action.busy} onClick={() => void retire(chosen)}>
              <Power size={14} />Đóng phòng đã chọn ({chosen.length})
            </Button>}
          </div>
        </div>
        {!visible.length && <EmptyState title={rooms.length ? 'Không có phòng phù hợp' : 'Chưa có phòng ảo'}
          description={rooms.length ? 'Thử thay đổi bộ lọc hoặc từ khóa.' : 'Tạo phòng thủ công hoặc đặt mục tiêu trong Cấu hình tự động.'} />}
        {visible.map(room => (
          <article className={`vr-room ${selected.includes(room.id) ? 'is-selected' : ''}`} key={room.id} aria-label={`Phòng ${room.code}`}>
            <div className="vr-identity">
              <label className="vr-check">
                <span className="sr-only">Chọn phòng {room.code}</span>
                <input type="checkbox" checked={!room.retiring && selected.includes(room.id)}
                  disabled={action.busy || room.retiring || (chosen.length >= maxSelection && !selected.includes(room.id))}
                  onChange={e => setSelected(e.target.checked ? [...selected, room.id] : selected.filter(id => id !== room.id))} />
              </label>
              <div>
                <strong>{room.name}</strong>
                <small><code>#{room.code}</code> · {room.manual ? 'Thủ công' : 'Tự động'}</small>
                <span className={`admin-status ${room.retiring ? 'danger' : room.status === 'PLAYING' ? 'success' : ''}`}>
                  <i aria-hidden="true" />{room.retiring ? 'Đang đóng' : room.status === 'FINISHED' ? 'Đã kết thúc' : roomStatusLabel(room.status)}
                </span>
              </div>
            </div>
            <div>
              <strong>{gameLabel(room.game)}{room.variant && (room.variant === 'OPEN' ? ' · Cờ ngửa' : ' · Cờ úp')}</strong>
              <small>{clockLabel(room.clock)} · {stakeLabel(room.xuStake)}</small>
              <small>{room.botVsBot ? 'AI đấu AI' : 'Người đấu AI'} · {room.nickname} ({room.elo} Elo)</small>
            </div>
            <div>
              <span>{room.humans} người · {room.bots} AI · {room.spectators} khán giả</span>
              <small>{room.connected} người kết nối · {room.allowSpectators ? 'Cho xem' : 'Không cho xem'}</small>
              <small>{room.expiresAt ? `Hết hạn ${new Date(room.expiresAt).toLocaleString('vi-VN')}` : 'Chưa đặt hạn'}</small>
            </div>
            <div className="admin-inline-actions vr-row-actions">
              {room.allowSpectators && !room.retiring && <a className="btn secondary" href={`/rooms/${encodeURIComponent(room.code)}?spectate=1`}
                target="_blank" rel="noopener noreferrer" aria-label={`Xem phòng ${room.code} trong thẻ mới`}><Eye size={15} />Xem</a>}
              <Button variant="secondary" aria-label={`Sửa phòng ${room.code}`} disabled={!room.editable || room.retiring}
                onClick={() => openEditor({ mode: 'edit', room })}><Pencil size={14} />Sửa</Button>
              <Button variant="secondary" aria-label={`Sao chép phòng ${room.code}`} onClick={() => openEditor({ mode: 'copy', room })}>
                <Copy size={14} />Sao chép
              </Button>
              <Button variant="danger" aria-label={`Đóng phòng ${room.code}`} disabled={room.retiring || action.busy}
                onClick={() => void retire([room])}><Power size={14} />Đóng</Button>
            </div>
          </article>
        ))}
        {filtered.length > pageSize && <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onChange={setPage} />}
      </section>
    </>
  )
}
