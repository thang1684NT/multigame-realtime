import type { ActiveRoom } from '@multigame/contracts'
import { Bot, Check, Copy, Eye, KeyRound, LogOut, Maximize2, Minimize2, PanelRight, Settings2, UserPlus, UsersRound } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useAppStore } from '../../stores/app.store'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'
import { useDialog } from '../../components/ui/DialogProvider'
import { Modal } from '../../components/ui/Modal'
import { Field, Select } from '../../components/ui/Field'
import { RoomSettings } from '../../features/room/components/RoomSettings'
import { ReadyCountdown } from '../../features/room/components/RoomPlayers'
import { InvitePicker } from '../../features/room/components/InvitePicker'
import { useFullscreen } from '../../features/room/hooks/useFullscreen'
import { FloatingRoomChat } from '../../features/room/components/FloatingRoomChat'
import { toast } from '../../stores/feedback.store'
import { gameHubPath } from '../../lib/game-navigation'
import { xuBothAccepted } from '../../features/xu/hooks'
import { Avatar } from '../../components/common/Avatar'
import { mediaUrl } from '../../utils/media'
import { useInventory } from '../../features/cosmetics/hooks/useCosmetics'
import { resolveUnoSkin } from './skin'
import { UnoRankBadge } from './UnoRank'
import { UnoSidebar } from './UnoSidebar'
import { useUnoLog } from './useUnoLog'
import './uno-room.css'
import './uno.css'

const UnoGame = lazy(() => import('./index'))

type RoomPanel = 'settings' | 'invite' | null
type BotDifficulty = 'easy' | 'medium' | 'hard'

export function UnoRoom({ room, panel, setPanel }: {
  room: ActiveRoom
  panel: RoomPanel
  setPanel: (panel: RoomPanel) => void
}) {
  const { socket, connected, account } = useAppStore()
  const action = useRoomActions()
  const dialog = useDialog()
  const fullscreen = useFullscreen()
  const inventory = useInventory('UNO')
  const skin = resolveUnoSkin(inventory.data?.equippedByGame?.UNO ?? inventory.data?.equipped)
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium')
  const [railOpen, setRailOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1700px)').matches)
  const state = room.unoState
  const log = useUnoLog(state, room.players)
  const host = room.hostSocketId === socket?.id
  const self = room.players.find(player => player.socketId === socket?.id)
  const readyDeadline = room.matchId ? undefined : room.readyDeadlineAt || undefined
  const waitingForBot = room.players.some(player => player.isBot && !player.ready && player.botReadyAt !== undefined)
  const canStart = Boolean(host && !state && room.players.length >= 2 && !readyDeadline && !waitingForBot && xuBothAccepted(room) &&
    (room.settings?.mode !== 'RANKED' || room.players.every(player => player.ready)))
  const canAddBot = Boolean(host && !state && room.settings?.mode !== 'RANKED' && room.players.length < room.maxPlayers)
  const botCount = room.players.filter(player => player.isBot).length
  const emptySeats = Math.max(0, room.maxPlayers - room.players.length)
  const isPractice = Boolean(room.settings?.botPractice)
  const addBot = () => void action.run(() => action.command('room:bot', { code: room.code, difficulty }))
  const fillBots = () => void action.run(async () => {
    /* The room:bot ack does not carry the room back, so re-read the store
       (kept current by room broadcasts) between additions. */
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = useAppStore.getState().room
      if (!current || current.players.length >= current.maxPlayers) return
      await action.command('room:bot', { code: room.code, difficulty })
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  })

  const ready = () => void action.run(() => action.command('room:ready', { code: room.code, ready: !self?.ready }))
  const start = () => void action.run(() => action.command('game:start', { code: room.code }))
  const leave = () => void action.run(async () => {
    if (!state || state.status === 'FINISHED' || await dialog.confirm('Rời ván đang chơi? Ván của bạn có thể bị xử thua.'))
      await action.leave(gameHubPath(room))
  })

  return (
    <section
      ref={fullscreen.ref}
      className={`uno-room ${state ? 'is-playing' : 'is-waiting'} ${fullscreen.active ? 'is-expanded' : ''} ${railOpen ? 'is-rail-open' : ''}`}
      aria-label="Bàn MỘT!"
    >
      <header className="uno-room-head">
        <div className="uno-room-brand">
          <span className="uno-room-mark" aria-hidden="true">MỘT!</span>
          <div className="uno-room-title">
            <span className="uno-room-eyebrow">
              {room.settings?.mode === 'RANKED' ? 'Đấu xếp hạng · 4 người' : 'Chơi vui · 2–6 người'}
              {room.settings?.xuStake ? ` · ${room.settings.xuStake} Xu` : ''}
            </span>
            <h1>{room.matchmakingManaged ? 'Bàn đấu xếp hạng' : room.name}</h1>
          </div>
        </div>
        <div className="uno-room-tools">
          <button
            type="button"
            className="uno-icon-btn"
            aria-label={railOpen ? 'Ẩn bảng tin bàn chơi' : 'Hiện bảng tin bàn chơi'}
            title={railOpen ? 'Ẩn bảng tin' : 'Hiện bảng tin'}
            aria-pressed={railOpen}
            onClick={() => setRailOpen(value => !value)}
          >
            <PanelRight size={18} />
          </button>
          {state && (
            <button
              type="button"
              className="uno-icon-btn"
              aria-label={fullscreen.active ? 'Thu nhỏ bàn chơi' : 'Toàn màn hình'}
              title={fullscreen.active ? 'Thu nhỏ' : 'Toàn màn hình'}
              aria-pressed={fullscreen.active}
              onClick={() => void fullscreen.toggle()}
            >
              {fullscreen.active ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}
          <button
            type="button"
            className="uno-room-code"
            onClick={() => void navigator.clipboard.writeText(room.code)
              .then(() => toast('Đã sao chép mã phòng.'))
              .catch(() => toast('Mã phòng: ' + room.code, 'info'))}
          >
            <span data-testid="active-room-code">{room.code}</span>
            <Copy size={13} aria-hidden="true" />
          </button>
          {(room.hasPassword || room.settings?.locked) && <span className="uno-room-lock"><KeyRound size={16} aria-label="Phòng có bảo mật" /></span>}
          {self && !account?.isGuest && (
            <button type="button" className="uno-icon-btn" aria-label="Mời bạn vào phòng" onClick={() => setPanel('invite')}>
              <UserPlus size={18} />
            </button>
          )}
          {self && state && room.settings?.allowSpectators && (
            <button
              type="button"
              className="uno-icon-btn"
              aria-label="Sao chép liên kết xem trận"
              onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/rooms/${room.code}?spectate=1`)
                .then(() => toast('Đã sao chép liên kết xem trận.'))
                .catch(() => toast('Vào xem bằng mã phòng: ' + room.code, 'info'))}
            >
              <Eye size={18} />
            </button>
          )}
          {host && (
            <button type="button" className="uno-icon-btn" aria-label="Cài đặt phòng" onClick={() => setPanel('settings')}>
              <Settings2 size={18} />
            </button>
          )}
          <button type="button" className="uno-icon-btn is-leave" aria-label="Rời phòng" onClick={leave}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {fullscreen.error && <p className="field-error" role="alert">{fullscreen.error}</p>}

      <div className="uno-room-layout">
        <main
          className="uno-play-area"
          style={{
            '--uno-room-skin': `url("${skin.tableLandscape}")`,
            '--uno-room-skin-portrait': `url("${skin.tablePortrait}")`
          } as React.CSSProperties}
        >
          {state ? (
            <Suspense fallback={<p className="uno-room-loading" role="status">Đang chia bài…</p>}>
              <UnoGame />
            </Suspense>
          ) : (
            <div className="uno-wait">
              <div className="uno-wait-hero">
                <div className="uno-wait-art" aria-hidden="true">
                  <img src="/skins/uno/default/cards/red-7.webp" alt="" />
                  <img src="/skins/uno/default/cards/wild.webp" alt="" />
                  <img src="/skins/uno/default/cards/blue-skip.webp" alt="" />
                </div>
                <div className="uno-wait-copy">
                  <span className="uno-room-eyebrow">{room.settings?.mode === 'RANKED' ? 'Phòng xếp hạng' : 'Phòng chơi vui'}</span>
                  <h2>{room.players.length < 2 ? 'Chờ thêm người vào bàn' : 'Đủ người rồi — sẵn sàng chia bài!'}</h2>
                  <p>
                    {room.players.length < 2
                      ? 'Rủ bạn bè bằng mã phòng, hoặc thêm bot để luyện tay trước.'
                      : isPractice
                        ? `${room.players.length}/${room.maxPlayers} người đã vào bàn. Bấm Bắt đầu khi sẵn sàng chia bài.`
                        : `${room.players.length}/${room.maxPlayers} người đã vào bàn. Bấm sẵn sàng để chủ phòng bắt đầu.`}
                  </p>
                  <button
                    type="button"
                    className="uno-wait-code"
                    onClick={() => void navigator.clipboard.writeText(room.code).then(() => toast('Đã sao chép mã phòng.')).catch(() => toast('Mã phòng: ' + room.code, 'info'))}
                  >
                    <span>Mã phòng</span>
                    <strong>{room.code}</strong>
                    <Copy size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <ul className="uno-wait-seats" aria-label="Người chơi trong phòng">
                {room.players.map(player => (
                  <li key={player.socketId} className={player.socketId === socket?.id ? 'is-self' : ''}>
                    <Avatar name={player.nickname} src={mediaUrl(player.avatarPath)} online={player.connected !== false} />
                    <span className="uno-wait-name">
                      <strong>{player.nickname}{player.socketId === socket?.id ? ' · Bạn' : ''}</strong>
                      {player.isBot
                        ? <small>Bot {player.difficulty === 'hard' ? 'khó' : player.difficulty === 'easy' ? 'dễ' : 'vừa'}</small>
                        : <UnoRankBadge rating={player.rating ?? 400} compact />}
                    </span>
                    <span className="uno-wait-seat-side">
                      <span className={`uno-wait-ready ${player.ready ? 'is-ready' : ''}`}>
                        {player.ready ? <><Check size={13} aria-hidden="true" />Sẵn sàng</> : 'Chưa sẵn sàng'}
                      </span>
                      {room.hostSocketId === player.socketId && <span className="uno-wait-host">Chủ bàn</span>}
                    </span>
                  </li>
                ))}
                {Array.from({ length: Math.max(0, room.maxPlayers - room.players.length) }, (_, index) => (
                  <li key={`empty-${index}`} className="is-empty">
                    <span className="uno-wait-empty-avatar" aria-hidden="true"><UsersRound size={18} /></span>
                    <span className="uno-wait-name"><strong>Chỗ trống</strong><small>Đang chờ người chơi</small></span>
                  </li>
                ))}
              </ul>

              {readyDeadline && (
                <p className="uno-wait-countdown" role="timer" aria-live="polite">
                  Đã ghép được trận! {self?.ready ? 'Chờ đối thủ xác nhận…' : <ReadyCountdown deadline={readyDeadline} />}
                </p>
              )}

              <div className="uno-wait-actions">
                {canAddBot && (
                  <div className="uno-wait-bot">
                    <Field id="uno-wait-bot" label={`Bot luyện tập · ${botCount}/${room.maxPlayers - 1}`}>
                      <Select id="uno-wait-bot" value={difficulty} onChange={event => setDifficulty(event.target.value as BotDifficulty)}>
                        <option value="easy">Dễ — có khi quên hô MỘT!</option>
                        <option value="medium">Vừa — chơi đều tay</option>
                        <option value="hard">Khó — ưu tiên lá hành động</option>
                      </Select>
                    </Field>
                    <button
                      type="button"
                      className="uno-btn is-quiet"
                      disabled={action.busy}
                      onClick={addBot}
                    >
                      <Bot size={17} aria-hidden="true" />Thêm bot
                    </button>
                    {emptySeats > 1 && (
                      <button
                        type="button"
                        className="uno-btn is-ghost"
                        disabled={action.busy}
                        onClick={fillBots}
                      >
                        Đổ đầy bàn
                      </button>
                    )}
                  </div>
                )}
                <div className="uno-wait-actions-main">
                  {self && (
                    <button type="button" className={`uno-btn ${self.ready ? 'is-quiet' : 'is-primary'}`} disabled={action.busy} onClick={ready}>
                      <Check size={17} aria-hidden="true" />{self.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
                    </button>
                  )}
                  {canStart && (
                    <button type="button" className="uno-btn is-lime" disabled={action.busy || waitingForBot} onClick={start}>
                      Bắt đầu ván MỘT! →
                    </button>
                  )}
                  {self && !account?.isGuest && (
                    <button type="button" className="uno-btn is-quiet" onClick={() => setPanel('invite')}>
                      <UserPlus size={17} aria-hidden="true" />Rủ bạn
                    </button>
                  )}
                </div>
                <p className="uno-wait-actions-note" role="status">
                  {waitingForBot
                    ? 'Bot đang chuẩn bị vào bàn…'
                    : canStart
                      ? isPractice
                        ? 'Đủ người rồi — bấm Bắt đầu để chia bài.'
                        : 'Đủ người rồi — chủ phòng bấm Bắt đầu để chia bài.'
                      : room.players.length < 2
                        ? 'Thêm bot hoặc rủ bạn vào bàn để bắt đầu.'
                        : host
                          ? 'Chờ mọi người sẵn sàng và đặt Xu.'
                          : 'Chờ chủ phòng bấm bắt đầu…'}
                </p>
              </div>
              {action.error && <p className="field-error" role="alert">{action.error}</p>}
              <div className="uno-wait-tips">
                <span>7 lá mỗi người</span>
                <span>30 giây/lượt</span>
                <span>Hô MỘT! trong 5 giây</span>
                <span>Không cộng dồn +2/+4</span>
              </div>
            </div>
          )}
          {/* No generic GameStartEffect here: the UNO felt already renders its
              own countdown, and stacking the shared one showed two numbers. */}
          {!connected && fullscreen.active && (
            <p className="uno-room-loading" role="status">Đang kết nối lại. Phòng được giữ chỗ tối đa 60 giây.</p>
          )}
        </main>
        <UnoSidebar room={room} log={log} onClose={() => setRailOpen(false)} />
      </div>

      {fullscreen.active && (
        <FloatingRoomChat key={room.code} room={room} socket={connected ? socket : null} currentSocketId={socket?.id ?? ''} />
      )}

      <Modal open={panel === 'settings'} onClose={() => setPanel(null)} title="Cài đặt phòng" className="uno-modal">
        <div className="uno-system">{host && <RoomSettings key={room.code + room.game} room={room} />}</div>
      </Modal>
      <Modal open={panel === 'invite'} onClose={() => setPanel(null)} title="Rủ bạn cùng chơi" className="uno-modal">
        <div className="uno-system"><InvitePicker room={room} /></div>
      </Modal>
    </section>
  )
}
