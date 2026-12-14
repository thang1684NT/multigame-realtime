import { memo, useState } from 'react'
import { BookOpen, Bot, Copy, LogOut, Maximize2, Minimize2, Settings2, UserPlus, UserRound, X } from 'lucide-react'
import { useAppStore } from '../../stores/app.store'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'
import { useFullscreen } from '../../features/room/hooks/useFullscreen'
import { useDialog } from '../../components/ui/DialogProvider'
import { Modal } from '../../components/ui/Modal'
import { Avatar } from '../../components/common/Avatar'
import { InvitePicker } from '../../features/room/components/InvitePicker'
import { RoomSettings } from '../../features/room/components/RoomSettings'
import { FloatingRoomChat } from '../../features/room/components/FloatingRoomChat'
import { toast } from '../../stores/feedback.store'
import { BotOptions, type Difficulty } from './BotOptions'
import { Face, Guide } from './Cards'
import { MeoTable } from './MeoTable'
import { MeoSidebar } from './MeoSidebar'
import './meono.css'

export default memo(function MeoRoom() {
  const socket = useAppStore(s => s.socket)
  const room = useAppStore(s => s.room)
  const account = useAppStore(s => s.account)
  const connected = useAppStore(s => s.connected)
  const action = useRoomActions()
  const dialog = useDialog()
  const fullscreen = useFullscreen()
  const [panel, setPanel] = useState<'invite' | 'settings' | 'rules' | null>(null)
  const [difficulty, setDifficulty] = useState<Difficulty>('medium')
  if (!room || room.game !== 'MEONO') return null
  const code = room.code, state = room.meoState
  const host = room.hostSocketId === socket?.id
  const me = room.players.find(p => p.socketId === socket?.id)
  const busy = !connected || action.busy
  const close = () => setPanel(null)
  const leave = () => void action.run(async () => {
    if (me && state && state.phase !== 'over' && state.me !== null && state.seats[state.me]?.alive &&
      !await dialog.confirm('Rời bàn bây giờ sẽ loại bạn khỏi ván. Rời phòng?')) return
    const latest = useAppStore.getState().room
    if (latest?.code === code && latest.matchId === room.matchId) await action.leave('/games/meo-no')
  })
  const ready = () => void action.run(() => action.command('room:ready', { code, ready: !me?.ready }))
  const waiting = room.players.length < 2 ? 'Cần thêm ít nhất một người hoặc bot.'
    : room.players.some(p => p.connected === false) ? 'Đang chờ kết nối lại…'
    : room.players.some(p => p.isBot && !p.ready) ? 'Mèo máy đang vào bàn…'
    : room.settings?.readyRequired && room.players.some(p => !p.ready && p.socketId !== room.hostSocketId) ? 'Chờ mọi người sẵn sàng.' : ''
  return <section ref={fullscreen.ref} className={`mn mn-room${fullscreen.active ? ' mn-expanded' : ''}`} aria-label="Phòng Mèo Nổ">
    <div className="mn-spread mn-bar">
      <div><span className="mn-tag">Mèo Nổ · {room.players.length}/5</span><h1>{room.name}</h1></div>
      <div className="mn-tools">
        <button aria-label="Sao chép mã phòng" onClick={() => void navigator.clipboard.writeText(code).then(() => toast('Đã sao chép mã phòng.')).catch(() => toast(code, 'info'))}><Copy /><span data-testid="active-room-code">{code}</span></button>
        <button aria-label="Luật Mèo Nổ" onClick={() => setPanel('rules')}><BookOpen /></button>
        {state && <MeoSidebar room={room} />}
        <button aria-label={fullscreen.active ? 'Thu nhỏ bàn chơi' : 'Toàn màn hình'} title={fullscreen.active ? 'Thu nhỏ' : 'Toàn màn hình'} aria-pressed={fullscreen.active} onClick={() => void fullscreen.toggle()}>
          {fullscreen.active ? <Minimize2 /> : <Maximize2 />}
        </button>
        {me && !account?.isGuest && <button aria-label="Mời bạn vào phòng" onClick={() => setPanel('invite')}><UserPlus /></button>}
        {host && <button aria-label="Cài đặt phòng" onClick={() => setPanel('settings')}><Settings2 /></button>}
        <button aria-label="Rời phòng" disabled={busy} onClick={leave}><LogOut /></button>
      </div>
    </div>
    {!connected && <p role="status">Đang kết nối lại…</p>}
    {action.error && <p role="alert">{action.error}</p>}
    {fullscreen.error && <p role="alert">{fullscreen.error}</p>}
    {state ? <MeoTable key={room.matchId} room={room} state={state} ready={ready} leave={leave} busy={busy} />
      : <div className="mn-columns mn-wait">
        <div className="mn-paper">
          <h2>Hội mèo đã có mặt</h2>
          <ol aria-label="Người chơi trong phòng">{room.players.map(player => <li className="mn-spread" key={player.socketId}>
            <Avatar name={player.nickname} src={player.avatarPath} fallback={<UserRound />} />
            <strong>{player.nickname}{player.socketId === socket?.id ? ' · Bạn' : ''}</strong>
            <small>{player.connected === false ? 'Mất kết nối' : player.socketId === room.hostSocketId ? 'Chủ phòng' : player.isBot ? 'Bot' : player.ready ? 'Sẵn sàng' : 'Đang chờ'}</small>
            {host && player.isBot && <button disabled={busy} aria-label={'Bỏ bot ' + player.nickname} onClick={() => void action.run(() => action.command('room:moderate', { code, target: player.socketId, action: 'KICK' }))}><X /></button>}
          </li>)}</ol>
          {host && room.players.length < room.maxPlayers && <>
            <BotOptions difficulty={difficulty} change={setDifficulty} />
            <button disabled={busy} onClick={() => void action.run(() => action.command('room:bot', { code, difficulty }))}><Bot />Thêm bot</button>
          </>}
        </div>
        <div className="mn-paper mn-practice">
          <div className="mn-fan" aria-hidden="true"><Face kind="defuse" /><Face kind="exploding-kitten" /><Face kind="nope" /></div>
          <h2>Đừng để mèo nổ!</h2>
          <p>{room.settings?.turnSeconds} giây/lượt · Miễn phí · {room.visibility === 'PRIVATE' ? 'Riêng tư' : 'Công khai'}</p>
          <p role="status">{waiting || (host ? 'Đủ người rồi, chia bài thôi!' : 'Chờ chủ phòng bắt đầu.')}</p>
          {host ? <button className="mn-hot" disabled={busy || !!waiting} onClick={() => void action.run(() => action.command('game:start', { code }))}>Bắt đầu ván Mèo Nổ</button>
            : me && <button className="mn-hot" disabled={busy} onClick={ready}>{me.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}</button>}
        </div>
      </div>}
    {!state && <FloatingRoomChat room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} />}
    {panel === 'rules' && <Guide close={close} />}
    {panel === 'invite' && <Modal open title="Mời bạn vào phòng" onClose={close}><InvitePicker room={room} /></Modal>}
    {panel === 'settings' && host && <Modal open title="Cài đặt phòng" onClose={close}><RoomSettings room={room} /></Modal>}
  </section>
})
