import type { ActiveRoom } from '@multigame/contracts'
import { ArrowLeft, Bot, Check, Copy, KeyRound, LogOut, Settings2, UserPlus } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../../features/room/hooks/useRoomActions'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Modal } from '../../../components/ui/Modal'
import { XiangqiBotPicker } from '../../../features/xiangqi/XiangqiBotPicker'
import { RoomSettings } from '../../../features/room/components/RoomSettings'
import { InvitePicker } from '../../../features/room/components/InvitePicker'
import { toast } from '../../../stores/feedback.store'
import { XiangqiPlayerCard } from './XiangqiPlayerCard'
import { XiangqiSidebar } from './XiangqiSidebar'
import { XiangqiButton, XiangqiDivider } from './XiangqiUi'
import { useXiangqiUi } from '../xiangqi-ui.store'

const XiangqiGame = lazy(() => import('../index'))

export function XiangqiRoom({ room }: { room: ActiveRoom }) {
  const { socket, connected, account } = useAppStore(), action = useRoomActions(), dialog = useDialog()
  const [panel, setPanel] = useState<'settings' | 'invite' | null>(null), [botElo, setBotElo] = useState(1000)
  const { expanded, setExpanded } = useXiangqiUi()
  useEffect(() => () => setExpanded(false), [setExpanded])
  useEffect(() => {
    if (!expanded) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) setExpanded(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [expanded, setExpanded])
  const host = room.hostSocketId === socket?.id, self = room.players.find(player => player.socketId === socket?.id)
  const state = room.xiangqiState, variant = state?.variant ?? room.settings?.xiangqiVariant ?? 'OPEN'
  const canStart = host && room.players.length === 2
  return <section className={`xq-system xq-room ${expanded ? 'xq-room-expanded' : ''}`} aria-label="Kỳ viện cờ tướng">
    <header className="xq-room-header room-header">
      <div className="xq-room-title"><Link to="/games/xiangqi" className="xq-icon-button" aria-label="Về sảnh cờ tướng, giữ phòng"><ArrowLeft size={18} /></Link><span className="xq-title-seal" aria-hidden="true">弈</span><div><span className="xq-eyebrow">{XIANGQI_VARIANTS[variant].label} · {room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Giải trí'}</span><h1>{room.name}</h1></div></div>
      <div className="xq-room-tools"><button className="xq-room-code" onClick={() => void navigator.clipboard.writeText(room.code).then(() => toast('Đã sao chép mã phòng.')).catch(() => toast('Mã phòng: ' + room.code, 'info'))}><span data-testid="active-room-code">{room.code}</span><Copy size={13} /></button>{(room.hasPassword || room.settings?.locked) && <KeyRound size={16} aria-label="Phòng có bảo mật" />}{self && !account?.isGuest && <button className="xq-icon-button" aria-label="Mời bạn vào phòng" onClick={() => setPanel('invite')}><UserPlus size={18} /></button>}{host && <button className="xq-icon-button" aria-label="Cài đặt phòng" onClick={() => setPanel('settings')}><Settings2 size={18} /></button>}<button className="xq-icon-button" aria-label="Rời phòng" onClick={() => void action.run(async () => { if (!state || state.winner || await dialog.confirm('Rời ván đang chơi? Ván của bạn có thể bị xử thua.')) await action.leave() })}><LogOut size={18} /></button></div>
    </header>
    <div className={`xq-room-layout ${state ? 'xq-room-playing' : ''}`}>
      <section className="xq-play-area" aria-label="Kỳ đài">
        {state ? <Suspense fallback={<p className="xq-callout" role="status">Đang chuẩn bị bàn cờ…</p>}><XiangqiGame /></Suspense> : <section className="xq-waiting" aria-label="Chờ khai cuộc">
          <div className="xq-waiting-art"><h2>Chờ khai cuộc</h2><p>{XIANGQI_VARIANTS[variant].label} · {room.players.length}/2 người chơi</p></div>
          <div className="xq-waiting-body"><XiangqiDivider /><div className="xq-waiting-players" aria-label="Danh sách thành viên">{(['b', 'r'] as const).map((color, index) => <XiangqiPlayerCard key={color} room={room} player={room.players[index === 0 ? 1 : 0]} color={color} now={Date.now()} />)}</div><p className="xq-muted">{room.players.length < 2 ? 'Mời bạn bằng mã phòng, hoặc luyện tập cùng kỳ thủ máy.' : 'Hai kỳ thủ đã nhập cuộc. Cùng sẵn sàng khai cuộc.'} Màu đỏ/đen được bốc ngẫu nhiên mỗi ván; bên đỏ đi trước.</p>
            <div className="xq-waiting-actions">{self && <XiangqiButton variant={self.ready ? 'secondary' : 'primary'} busy={action.busy} onClick={() => void action.run(() => action.command('room:ready', { code: room.code, ready: !self.ready }))}><Check size={17} />{self.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}</XiangqiButton>}{canStart && <XiangqiButton busy={action.busy} onClick={() => void action.run(() => action.command('game:start', { code: room.code }))}>Bắt đầu cờ tướng →</XiangqiButton>}</div>
            {host && room.players.length < 2 && room.settings?.mode !== 'RANKED' && <div className="xq-waiting-bot"><XiangqiBotPicker id="xq-waiting-level" value={botElo} onChange={setBotElo} /><XiangqiButton variant="secondary" busy={action.busy} onClick={() => void action.run(() => action.command('room:bot', { code: room.code, elo: botElo }))}><Bot size={17} />Thêm bot</XiangqiButton></div>}
          </div>
        </section>}
        {!connected && <p role="status" className="xq-callout">Đang kết nối lại. Phòng được giữ chỗ tối đa 60 giây.</p>}{action.error && <p role="alert" className="field-error">{action.error}</p>}
      </section>
      <XiangqiSidebar room={room} />
    </div>
    <Modal open={panel === 'settings'} onClose={() => setPanel(null)} title="Cài đặt phòng"><div className="xq-system xq-modal-content">{host && <RoomSettings key={room.code + room.game} room={room} />}</div></Modal>
    <Modal open={panel === 'invite'} onClose={() => setPanel(null)} title="Rủ bạn cùng chơi"><div className="xq-system xq-modal-content"><InvitePicker room={room} /></div></Modal>
  </section>
}
