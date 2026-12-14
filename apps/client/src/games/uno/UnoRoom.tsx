import type { ActiveRoom } from '@multigame/contracts'
import { Bot, Check, Copy, Eye, KeyRound, LogOut, Maximize2, Minimize2, PanelRight, Settings2, UserPlus, UsersRound } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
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
import { Avatar } from '../../components/common/Avatar'
import { mediaUrl } from '../../utils/media'
import { useInventory } from '../../features/cosmetics/hooks/useCosmetics'
import { resolveUnoSkin } from './skin'
import { UnoRankBadge } from './UnoRank'
import { UnoSidebar } from './UnoSidebar'
import { useUnoLog } from './useUnoLog'
import { leaveWarning, minimumPlayers, nextStake, startBlocker } from './roomRules'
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
  const [railOpen, setRailOpen] = useState(() => window.matchMedia?.('(min-width: 1281px)').matches ?? false)
  const railToggle = useRef<HTMLButtonElement>(null)
  const [unread, setUnread] = useState(false)
  useEffect(() => {
    const media = window.matchMedia?.('(min-width: 1281px)')
    const changeLayout = () => setRailOpen(Boolean(media?.matches))
    media?.addEventListener('change', changeLayout)
    return () => media?.removeEventListener('change', changeLayout)
  }, [])
  const state = room.unoState
  const log = useUnoLog(state, room.players, room.finishReason)
  const required = minimumPlayers(room)
  const stake = nextStake(room)
  const stakeHeld = room.players.every(player => player.isBot || (player.accountId && room.settings?.xuAcceptedBy?.includes(player.accountId)))
  const host = room.hostSocketId === socket?.id
  const self = room.players.find(player => player.socketId === socket?.id)
  const readyDeadline = room.matchId ? undefined : room.readyDeadlineAt || undefined
  const blocker = startBlocker(room)
  const canStart = host && !state && !readyDeadline && !blocker
  const canAddBot = Boolean(host && !state && room.settings?.mode !== 'RANKED' && room.players.length < room.maxPlayers)
  const botCount = room.players.filter(player => player.isBot).length
  const emptySeats = Math.max(0, room.maxPlayers - room.players.length)
  const busy = action.busy || !connected
  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(message)
    } catch { toast('Mã phòng: ' + room.code, 'info') }
  }
  const copyCode = () => void copy(room.code, 'Đã sao chép mã phòng.')
  const addBot = () => void action.run(() => action.command('room:bot', { code: room.code, difficulty }))
  const fillBots = () => void action.run(async () => {
    /* The room:bot ack does not carry the room back, so re-read the store
       (kept current by room broadcasts) between additions. */
    for (let attempt = 0; attempt < emptySeats; attempt++) {
      const current = useAppStore.getState().room
      if (current?.code !== room.code || current.unoState || current.hostSocketId !== socket?.id || current.players.length >= current.maxPlayers) return
      await action.command('room:bot', { code: room.code, difficulty })
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  })

  const ready = () => void action.run(async () => {
    if (self?.ready && readyDeadline && !await dialog.confirm('Hủy sẵn sàng? Bạn có thể mất ghế khi hết thời gian xác nhận.')) return
    await action.command('room:ready', { code: room.code, ready: !self?.ready })
  })
  const start = () => void action.run(() => action.command('game:start', { code: room.code }))
  const leave = () => void action.run(async () => {
    const warning = leaveWarning(room, socket?.id)
    if (warning && !await dialog.confirm(warning)) return
    const current = useAppStore.getState().room
    if (current?.code === room.code && current.matchId === room.matchId) await action.leave(gameHubPath(room))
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
              {!state && stake ? ` · ${stake}` : ''}
            </span>
            <h1>{room.matchmakingManaged ? 'Bàn đấu xếp hạng' : room.name}</h1>
          </div>
        </div>
        <div className="uno-room-tools">
          <button
            type="button"
            ref={railToggle}
            className="uno-icon-btn uno-rail-toggle"
            aria-label={railOpen ? 'Ẩn bảng tin bàn chơi' : 'Hiện bảng tin bàn chơi'}
            title={railOpen ? 'Ẩn bảng tin' : 'Hiện bảng tin'}
            aria-expanded={railOpen}
            aria-controls="uno-rail"
            onClick={() => setRailOpen(value => !value)}
          >
            <PanelRight size={18} />
            {unread && !railOpen && <i className="uno-tab-dot" role="img" aria-label="Có tin nhắn mới" />}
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
            onClick={copyCode}
            title="Sao chép mã phòng"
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
              onClick={() => void copy(`${window.location.origin}/rooms/${room.code}?spectate=1`, 'Đã sao chép liên kết xem trận.')}
            >
              <Eye size={18} />
            </button>
          )}
          {host && (
            <button type="button" className="uno-icon-btn" aria-label="Cài đặt phòng" onClick={() => setPanel('settings')}>
              <Settings2 size={18} />
            </button>
          )}
          <button type="button" className="uno-icon-btn is-leave" aria-label="Rời phòng" disabled={busy} onClick={leave}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {fullscreen.error && <p className="field-error" role="alert">{fullscreen.error}</p>}
      {state && action.error && <p className="field-error" role="alert">{action.error}</p>}

      <div className="uno-room-layout">
        <div
          className="uno-play-area"
          style={{
            '--uno-room-skin': `url("${skin.tableLandscape}")`,
            '--uno-room-skin-portrait': `url("${skin.tablePortrait}")`
          } as React.CSSProperties}
        >
          {state ? (
            <Suspense fallback={<p className="uno-room-loading" role="status"><img src={skin.cardBack} alt="" />Đang chia bài…</p>}>
              <UnoGame key={room.code + state.startsAt} />
            </Suspense>
          ) : room.matchId ? <p className="uno-room-loading" role="status">Đang đồng bộ ván MỘT!…</p> : (
            <div className="uno-wait">
              <div className="uno-wait-hero">
                <div className="uno-wait-art" aria-hidden="true">
                  <img src={`${skin.cardFacesBase}/red-7.webp`} alt="" />
                  <img src={skin.cardBack} alt="" />
                  <img src={`${skin.cardFacesBase}/blue-skip.webp`} alt="" />
                </div>
                <div className="uno-wait-copy">
                  <span className="uno-room-eyebrow">{room.settings?.mode === 'RANKED' ? 'Phòng xếp hạng' : 'Phòng chơi vui'}</span>
                  <h2>{room.players.length < required ? 'Chờ thêm người vào bàn' : 'Đủ người rồi — sẵn sàng chia bài!'}</h2>
                  <p>
                    {room.players.length < required
                      ? `Cần thêm ${required - room.players.length} người. Rủ bạn bằng mã phòng${canAddBot ? ' hoặc thêm bot để luyện tập' : ''}.`
                      : canStart
                        ? `${room.players.length}/${room.maxPlayers} người đã vào bàn. Bấm Bắt đầu khi sẵn sàng chia bài.`
                        : `${room.players.length}/${room.maxPlayers} người đã vào bàn. Bấm sẵn sàng để chủ phòng bắt đầu.`}
                  </p>
                  <button
                    type="button"
                    className="uno-wait-code"
                    onClick={copyCode}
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
                      <span className={`uno-wait-ready ${player.connected !== false && player.ready ? 'is-ready' : ''}`}>
                        {player.connected === false ? 'Mất kết nối' : player.ready ? <><Check size={13} aria-hidden="true" />Sẵn sàng</> : 'Chưa sẵn sàng'}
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
                {stake && <p role="status" id="uno-wait-stake" className="uno-stake-note">
                  {stakeHeld ? 'Đã giữ' : 'Khi bắt đầu sẽ tự động đặt'} {stake}.
                </p>}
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
                      disabled={busy}
                      onClick={addBot}
                    >
                      <Bot size={17} aria-hidden="true" />Thêm bot
                    </button>
                    {emptySeats > 1 && (
                      <button
                        type="button"
                        className="uno-btn is-ghost"
                        disabled={busy}
                        onClick={fillBots}
                      >
                        Đổ đầy bàn
                      </button>
                    )}
                  </div>
                )}
                <div className="uno-wait-actions-main">
                  {self && (
                    <button type="button" aria-describedby={stake ? 'uno-wait-stake' : undefined} className={`uno-btn ${self.ready ? 'is-quiet' : 'is-primary'}`} disabled={busy} onClick={ready}>
                      <Check size={17} aria-hidden="true" />{self.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
                    </button>
                  )}
                  {canStart && (
                    <button type="button" aria-describedby={stake ? 'uno-wait-stake' : undefined} className="uno-btn is-lime" disabled={busy} onClick={start}>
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
                  {!connected ? 'Đang kết nối lại…' : action.busy ? 'Đang cập nhật bàn chơi…'
                    : readyDeadline ? 'Ván bắt đầu khi tất cả xác nhận.'
                    : blocker ?? (canStart ? 'Đủ người rồi — bấm Bắt đầu để chia bài.' : 'Chờ chủ phòng bấm bắt đầu…')}
                </p>
              </div>
              {action.error && <p className="field-error" role="alert">{action.error}</p>}
              <div className="uno-wait-tips">
                <span>7 lá mỗi người</span>
                <span>{room.settings?.turnSeconds ?? 30} giây/lượt</span>
                <span>Hô MỘT! trong 5 giây</span>
                <span>Không cộng dồn +2/+4</span>
              </div>
            </div>
          )}
        </div>
        <UnoSidebar key={room.code} room={room} log={log} open={railOpen} onUnread={setUnread} onClose={() => {
          setRailOpen(false)
          railToggle.current?.focus()
        }} />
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
