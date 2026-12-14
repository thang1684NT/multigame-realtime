import { useState } from 'react'
import { Activity, Bot, DoorOpen, List, Plus, RefreshCw, SlidersHorizontal, Users, Wallet } from 'lucide-react'
import type { VirtualDashboard } from '@multigame/contracts/admin'
import { Button } from '../../../components/ui/Button'
import { Loading, ErrorState } from '../../../components/feedback/Feedback'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { gameLabel } from '../labels'
import { AdminHeading } from './AdminShared'
import { AdminBotFinance } from './AdminBotFinance'
import { VirtualRoomList } from './VirtualRoomList'
import { VirtualSettings } from './VirtualSettings'
import { VirtualRoomEditor, type RoomEditorState } from './VirtualRoomEditor'
import { virtualGames, virtualPath } from './virtualRoomOptions'
import '../../../styles/admin-virtual-rooms.css'

const tabs = [
  { id: 'rooms', label: 'Danh sách phòng', icon: List },
  { id: 'auto', label: 'Cấu hình tự động', icon: SlidersHorizontal },
  { id: 'profiles', label: 'Hồ sơ AI', icon: Bot },
  { id: 'finance', label: 'Tài chính & lịch sử', icon: Wallet }
] as const
type Tab = (typeof tabs)[number]['id']

function Overview({ data }: { data: VirtualDashboard }) {
  const { rooms, totalRooms, capacity, virtualCapacity, humanRooms, online } = data
  const manual = rooms.filter(room => room.manual).length
  const stats = [
    { label: 'Tổng phòng ảo', value: rooms.length, icon: Bot, note: `${manual} thủ công · ${rooms.length - manual} tự động` },
    { label: 'Phòng có người chơi thật', value: data.occupiedRooms, icon: Users,
      note: `${rooms.reduce((sum, room) => sum + room.humans, 0)} người trong phòng ảo` },
    { label: 'Phòng chờ trống · người đấu AI', value: data.emptyWaitingRooms, icon: DoorOpen,
      note: `${rooms.filter(room => room.retiring).length} phòng đang đóng` },
    { label: 'Đang chơi', value: rooms.filter(room => room.status === 'PLAYING').length, icon: Activity,
      note: `${rooms.filter(room => room.botVsBot).length} phòng AI đấu AI` }
  ]
  return (
    <section aria-label="Tổng quan phòng ảo">
      <div className="admin-kpi-grid vr-stats">
        {stats.map(({ label, value, icon: Icon, note }) => (
          <div className="admin-kpi" key={label}>
            <div>{label}<Icon size={18} aria-hidden="true" /></div>
            <strong>{value}</strong><small>{note}</small>
          </div>
        ))}
      </div>
      <div className="surface vr-targets">
        {virtualGames.map(game => {
          const target = data.targets[game]
          const active = rooms.filter(room => room.game === game)
          const limit = data.config.games[game].limit
          return (
            <div key={game}>
              <div className="vr-between"><strong>{gameLabel(game)}</strong><span>{active.length} / {limit} phòng</span></div>
              <progress aria-label={`Giới hạn ${gameLabel(game)}`} value={active.length} max={limit || 1} />
              <small>Mục tiêu tự động · {target.waiting} chờ · {target.exhibition} AI đấu AI</small>
            </div>
          )
        })}
        <div>
          <div className="vr-between"><strong>Sức chứa phòng ảo</strong><span>{totalRooms} / {virtualCapacity} phòng</span></div>
          <progress aria-label="Sức chứa phòng ảo" max={virtualCapacity || 1} value={Math.min(totalRooms, virtualCapacity)} />
          <small>{online} trực tuyến · {humanRooms} phòng người chơi · Sức chứa toàn hệ thống {capacity} phòng</small>
        </div>
      </div>
    </section>
  )
}

export default function AdminVirtualRooms() {
  const query = useApiQuery<VirtualDashboard>('admin-virtual-rooms', virtualPath, true, 15000)
  const [tab, setTab] = useState<Tab>('rooms')
  const [editor, setEditor] = useState<RoomEditorState | null>(null)
  const { data } = query
  const refresh = async () => { await query.refetch() }

  return (
    <>
      <AdminHeading title="Phòng ảo" description="Theo dõi phòng cờ, điều chỉnh số phòng tự động và quản lý đối thủ AI."
        action={<div className="admin-inline-actions">
          <Button variant="secondary" busy={query.isFetching} onClick={refresh}><RefreshCw size={15} />Làm mới</Button>
          <Button disabled={!data} onClick={() => setEditor({ mode: 'create' })}><Plus size={16} />Tạo phòng ảo</Button>
        </div>}
      />
      {query.error && <ErrorState message={query.error.message} retry={refresh} />}
      {!data && !query.error && <Loading label="Đang tải phòng ảo…" />}
      {data && <>
        <Overview data={data} />
        <p className="vr-updated">Cập nhật {new Date(query.dataUpdatedAt).toLocaleTimeString('vi-VN')} · Tự làm mới mỗi 15 giây</p>
        <div className="admin-detail-tabs vr-tabs" role="tablist" aria-label="Quản lý phòng ảo">
          {tabs.map(({ id, label, icon: Icon }, index) => (
            <button key={id} type="button" role="tab" id={`vr-tab-${id}`} aria-selected={tab === id}
              aria-controls={`vr-panel-${id}`} tabIndex={tab === id ? 0 : -1}
              className={`admin-detail-tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}
              onKeyDown={event => {
                const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key]
                if (next === undefined) return
                event.preventDefault()
                const target = tabs[(next + tabs.length) % tabs.length].id
                setTab(target)
                document.getElementById(`vr-tab-${target}`)?.focus()
              }}>
              <Icon size={16} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        <div role="tabpanel" hidden={tab !== 'rooms'} aria-labelledby="vr-tab-rooms" id="vr-panel-rooms">
          <VirtualRoomList rooms={data.rooms} openEditor={setEditor} refresh={refresh} />
        </div>
        <VirtualSettings data={data} tab={tab} refresh={refresh} />
        <div role="tabpanel" hidden={tab !== 'finance'} aria-labelledby="vr-tab-finance" id="vr-panel-finance">
          {tab === 'finance' && <AdminBotFinance />}
        </div>
        {editor && <VirtualRoomEditor editor={editor} data={data} refresh={refresh} close={() => setEditor(null)} />}
      </>}
    </>
  )
}
