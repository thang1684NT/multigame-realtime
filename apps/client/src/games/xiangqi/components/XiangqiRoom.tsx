import type { ActiveRoom } from '@multigame/contracts'
import { Bot, Check, Copy, Eye, KeyRound, LogOut, Maximize2, Minimize2, Settings2, UserPlus } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { XIANGQI_VARIANTS } from '@multigame/contracts/xiangqi'
import { useAppStore } from '../../../stores/app.store'
import { useRoomActions } from '../../../features/room/hooks/useRoomActions'
import { BoardViewContext } from '../../../features/room/context/BoardViewContext'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Modal } from '../../../components/ui/Modal'
import { XiangqiBotPicker } from '../../../features/xiangqi/XiangqiBotPicker'
import { RoomSettings } from '../../../features/room/components/RoomSettings'
import { InvitePicker } from '../../../features/room/components/InvitePicker'
import { toast } from '../../../stores/feedback.store'
import { XiangqiPlayerCard } from './XiangqiPlayerCard'
import { XiangqiSidebar } from './XiangqiSidebar'
import { XiangqiButton, XiangqiDivider } from './XiangqiUi'
import { useFullscreen } from '../../../features/room/hooks/useFullscreen'
import { FloatingRoomChat } from '../../../features/room/components/FloatingRoomChat'
import { useXiangqiCosmetics } from '../../../features/xiangqi-skins/context'
import { xiangqiSkinStyle } from '../../../features/xiangqi-skins/resolve'
import { GameBackButton } from '../../../components/common/GameBackButton'
import { gameHubPath } from '../../../lib/game-navigation'
import { GameStartEffect } from '../../../features/game/components/GameStartEffect'
import { XuStakePanel } from '../../../features/xu/components/XuStakePanel'
import { xuBothAccepted } from '../../../features/xu/hooks'

const XiangqiGame = lazy(() => import('../index'))

export function XiangqiRoom({ room }: { room: ActiveRoom }) {
  const { socket, connected, account } = useAppStore(), action = useRoomActions(), dialog = useDialog()
  const { skin } = useXiangqiCosmetics()
  const [panel, setPanel] = useState<'settings' | 'invite' | null>(null), [botElo, setBotElo] = useState(1000)
  const [viewedPlayer, setViewedPlayer] = useState<string | null>(null)
  const fullscreen = useFullscreen()
  const host = room.hostSocketId === socket?.id, self = room.players.find(player => player.socketId === socket?.id)
  const state = room.xiangqiState, variant = state?.variant ?? room.settings?.xiangqiVariant ?? 'OPEN'
  const perspective = viewedPlayer === 'self' ? null : room.players.some(player => player.socketId === viewedPlayer) ? viewedPlayer : room.players[0]?.socketId ?? null
  const pendingRanked = Boolean(room.readyDeadlineAt) && !room.matchId
  const [readyNow, setReadyNow] = useState(() => Date.now())
  useEffect(() => {
    if (!pendingRanked) return
    const timer = setInterval(() => setReadyNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [pendingRanked, room.readyDeadlineAt])
  const readySecondsLeft = pendingRanked ? Math.max(0, Math.ceil(((room.readyDeadlineAt ?? 0) - readyNow) / 1000)) : 0
  const canStart = host && !pendingRanked && room.players.length === 2 && xuBothAccepted(room)
  return <section ref={fullscreen.ref} className={`xq-system xq-room ${state ? 'xq-playing-screen' : ''} ${fullscreen.active ? 'xq-room-expanded' : ''}`} aria-label="Kỳ viện cờ tướng">
    <header className="xq-room-header room-header">
      <div className="xq-room-title">{fullscreen.active && <GameBackButton roomCode={room.code} />}<span className="xq-title-seal" aria-hidden="true">弈</span><div>{room.matchmakingManaged ? <h1>{XIANGQI_VARIANTS[variant].label} · 20+0</h1> : <><span className="xq-eyebrow">{XIANGQI_VARIANTS[variant].label} · {room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'}</span><h1>{room.name}</h1></>}</div></div>
      {state && <button type="button" className="xq-expand" aria-label={fullscreen.active ? 'Thu gọn bàn cờ' : 'Mở rộng bàn cờ'} aria-pressed={fullscreen.active} onClick={() => void fullscreen.toggle()}>{fullscreen.active ? <Minimize2 size={18} /> : <Maximize2 size={18} />}<span>{fullscreen.active ? 'Thu nhỏ' : 'Toàn màn hình'}</span></button>}
      <div className="xq-room-tools"><button className="xq-room-code" onClick={() => void navigator.clipboard.writeText(room.code).then(() => toast('Đã sao chép mã phòng.')).catch(() => toast('Mã phòng: ' + room.code, 'info'))}><span data-testid="active-room-code">{room.code}</span><Copy size={13} /></button>{(room.hasPassword || room.settings?.locked) && <KeyRound size={16} aria-label="Phòng có bảo mật" />}{self && !account?.isGuest && <button className="xq-icon-button" aria-label="Mời bạn vào phòng" onClick={() => setPanel('invite')}><UserPlus size={18} /></button>}{host && <button className="xq-icon-button" aria-label="Cài đặt phòng" onClick={() => setPanel('settings')}><Settings2 size={18} /></button>}<button className="xq-icon-button" aria-label="Rời phòng" onClick={() => void action.run(async () => { if (!state || state.winner || await dialog.confirm('Rời ván đang chơi? Ván của bạn có thể bị xử thua.')) await action.leave(gameHubPath(room)) })}><LogOut size={18} /></button></div>
    </header>
    {fullscreen.error && <p className="field-error" role="alert">{fullscreen.error}</p>}
    {!self && state && <div className="spectator-toolbar">
      <span><Eye size={16} />Đang xem</span>
      <div role="group" aria-label="Góc nhìn người chơi">
        {room.players.map(player => <button type="button" key={player.socketId}
          aria-pressed={perspective === player.socketId}
          onClick={() => setViewedPlayer(player.socketId)}>
          <span>{state.players.r.socketId === player.socketId ? 'Đỏ' : 'Đen'}</span>{player.nickname}
        </button>)}
        <button type="button" aria-pressed={viewedPlayer === 'self'} onClick={() => setViewedPlayer('self')}>
          <span>Skin</span>Skin của tôi
        </button>
      </div>
    </div>}
    <BoardViewContext.Provider value={!self ? perspective : null}>
    <div className={`xq-room-layout ${state ? 'xq-room-playing' : ''}`}>
      <section className={`xq-play-area ${skin.active && skin.background ? 'xq-skin-thuy-mac' : ''}`} style={xiangqiSkinStyle(skin)} aria-label="Kỳ đài">
        {state ? <Suspense fallback={<p className="xq-callout" role="status">Đang chuẩn bị bàn cờ…</p>}><XiangqiGame /></Suspense> : <section className="xq-waiting" aria-label="Chờ khai cuộc">
          <div className="xq-waiting-art"><h2>Chờ khai cuộc</h2><p>{XIANGQI_VARIANTS[variant].label} · {room.players.length}/2 người chơi</p></div>
          <div className="xq-waiting-body"><XiangqiDivider /><div className="xq-waiting-players" aria-label="Danh sách thành viên">{(['b', 'r'] as const).map((color, index) => <XiangqiPlayerCard key={color} room={room} player={room.players[index === 0 ? 1 : 0]} color={color} now={Date.now()} />)}</div><p className="xq-muted">{room.players.length < 2 ? 'Mời bạn bằng mã phòng, hoặc luyện tập cùng kỳ thủ máy.' : 'Hai kỳ thủ đã nhập cuộc. Cùng sẵn sàng khai cuộc.'} Màu đỏ/đen được bốc ngẫu nhiên mỗi ván; bên đỏ đi trước.</p>
            {pendingRanked && <p className="xq-muted ready-countdown" role="timer" aria-live="polite">Đã ghép được trận! {self?.ready ? 'Chờ đối thủ xác nhận…' : `Bấm Sẵn sàng trong ${readySecondsLeft}s`}</p>}
            <XuStakePanel room={room} />
            <div className="xq-waiting-actions">{self && <XiangqiButton variant={self.ready ? 'secondary' : 'primary'} busy={action.busy} onClick={() => void action.run(() => action.command('room:ready', { code: room.code, ready: !self.ready }))}><Check size={17} />{self.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}</XiangqiButton>}{canStart && <XiangqiButton busy={action.busy} onClick={() => void action.run(() => action.command('game:start', { code: room.code }))}>Bắt đầu cờ tướng →</XiangqiButton>}</div>
            {host && room.players.length < 2 && room.settings?.mode !== 'RANKED' && <div className="xq-waiting-bot"><XiangqiBotPicker id="xq-waiting-level" value={botElo} onChange={setBotElo} /><XiangqiButton variant="secondary" busy={action.busy} onClick={() => void action.run(() => action.command('room:bot', { code: room.code, elo: botElo }))}><Bot size={17} />Thêm bot</XiangqiButton></div>}
          </div>
        </section>}
        {state && !state.winner && <GameStartEffect matchId={room.matchId} startsAt={state.startsAt} />}
        {!connected && <p role="status" className="xq-callout">Đang kết nối lại. Phòng được giữ chỗ tối đa 60 giây.</p>}{action.error && <p role="alert" className="field-error">{action.error}</p>}
      </section>
      <XiangqiSidebar room={room} />
    </div>
    </BoardViewContext.Provider>
    {fullscreen.active && <FloatingRoomChat key={room.code} room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} />}
    <Modal open={panel === 'settings'} onClose={() => setPanel(null)} title="Cài đặt phòng"><div className="xq-system xq-modal-content">{host && <RoomSettings key={room.code + room.game} room={room} />}</div></Modal>
    <Modal open={panel === 'invite'} onClose={() => setPanel(null)} title="Rủ bạn cùng chơi"><div className="xq-system xq-modal-content"><InvitePicker room={room} /></div></Modal>
  </section>
}
