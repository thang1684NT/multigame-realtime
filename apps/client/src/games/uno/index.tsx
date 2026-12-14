import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Hand, HelpCircle, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useAppStore } from '../../stores/app.store'
import { lobbyClient } from '../../lib/socket'
import { useInventory } from '../../features/cosmetics/hooks/useCosmetics'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'
import { Modal } from '../../components/ui/Modal'
import { useDialog } from '../../components/ui/DialogProvider'
import { leaveWarning } from './roomRules'
import { gameHubPath } from '../../lib/game-navigation'
import type { UnoAction, UnoCard, UnoColor, UnoPublicState, UnoSeat as UnoSeatState } from '@multigame/contracts/uno'
import {
  colorLabel,
  isPlayableUno,
  isWildUnoCard,
  resolveUnoSkin,
  unoCardLabel
} from './skin'
import { UnoCardImage, UnoHandCard, handFanGeometry } from './UnoCard'
import { UnoSelfPod, UnoSeatPod, seatsFor } from './UnoSeat'
import { UnoResult } from './UnoResult'
import './uno.css'

const COLOR_OPTIONS: Array<{ value: UnoColor; label: string; className: string; hint: string }> = [
  { value: 'RED', label: 'Đỏ', className: 'is-red', hint: 'Nóng bỏng tay' },
  { value: 'YELLOW', label: 'Vàng', className: 'is-yellow', hint: 'Chói lóa' },
  { value: 'GREEN', label: 'Xanh lá', className: 'is-green', hint: 'Mát rượi' },
  { value: 'BLUE', label: 'Xanh dương', className: 'is-blue', hint: 'Lạnh sống lưng' }
]

function useTableClock(state: UnoPublicState | null) {
  const [, wake] = useState(Date.now)
  const now = Date.now()
  // Align to the server deadlines, including the separate 5s call window.
  const next = state?.status === 'PLAYING' ? Math.min(...[state.startsAt, state.turnDeadlineAt, state.unoWindow?.expiresAt ?? 0]
    .filter(deadline => deadline > now)
    .map(deadline => now + ((deadline - now) % 1000 || 1000))) : Infinity
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const update = () => wake(Date.now())
    const timer = window.setTimeout(update, Math.max(0, next - Date.now()))
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [next])
  return now
}

function playSfx(src: string) {
  try {
    const audio = new Audio(src)
    void audio.play().catch(() => undefined)
  } catch {
    /* Audio unavailable; gameplay continues silently. */
  }
}

function useElementWidth<T extends HTMLElement>(visible: boolean) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(820)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !visible) return
    const update = () => setWidth(element.clientWidth || 820)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [visible])
  return { ref, width }
}

function lastActionText(state: UnoPublicState, meId: string) {
  const action = state.lastAction
  if (!action) return null
  const actor = action.socketId === meId ? 'Bạn' : state.seats.find(seat => seat.socketId === action.socketId)?.nickname ?? 'Người chơi'
  switch (action.type) {
    case 'play': return `${actor} đánh ${state.discardTop ? unoCardLabel(state.discardTop) : 'bài'}`
    case 'draw': return `${actor} rút bài`
    case 'pass': return `${actor} bỏ lượt`
    case 'callUno': return `${actor} hô MỘT!`
    case 'timeout': return `${actor} hết thời gian`
    case 'unoPenalty': return `${actor} quên hô MỘT! · rút 2 lá`
  }
}

function invalidReason(card: UnoCard, state: UnoPublicState, myTurn: boolean): string {
  if (state.status !== 'PLAYING') return 'Ván đã kết thúc.'
  if (!myTurn) return 'Chưa đến lượt bạn — chờ người chơi trước đánh xong.'
  if (state.drawnCardId && card.id !== state.drawnCardId) return 'Bạn vừa rút bài: chỉ được đánh lá vừa rút hoặc bỏ lượt.'
  const top = state.discardTop
  if (!top) return 'Chưa có lá nào trên bàn.'
  const color = colorLabel(state.currentColor)
  const value = top.type === 'NUMBER' ? `số ${top.value}` : unoCardLabel(top)
  return `Lá này không hợp: cần màu ${color ?? 'đang chọn'} hoặc ${value}.`
}

export default function UnoGame() {
  const action = useRoomActions()
  const dialog = useDialog()
  const { room, socket, connected } = useAppStore()
  const inventory = useInventory('UNO')
  const loadout = inventory.data?.equippedByGame?.UNO ?? inventory.data?.equipped
  /* The resolver returns a fresh object; memoising it keeps memoised cards
     and every audio effect dependency stable between clock ticks. */
  const skin = useMemo(() => resolveUnoSkin(loadout), [loadout])
  const state: UnoPublicState | null = room?.unoState ?? null
  const socketId = socket?.id ?? ''
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingWild, setPendingWild] = useState<UnoCard | null>(null)
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem('uno-muted') === '1' } catch { return false }
  })
  const [showHelp, setShowHelp] = useState(false)
  const [resultOpen, setResultOpen] = useState(true)
  const [shaking, setShaking] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const request = useRef<UnoAction | null>(null)
  const lastSoundKey = useRef<string | null>(null)
  const now = useTableClock(state)
  const me = room?.players.find(player => player.socketId === socketId)
  const mySeat = state?.seats.find(seat => seat.socketId === socketId)
  const isSpectator = Boolean(room?.spectators?.some(person => person.socketId === socketId))
  const synced = Boolean(connected && socketId && (isSpectator || (me && mySeat?.connected && mySeat.cardCount === state?.hand.length)))
  const hand = useElementWidth<HTMLDivElement>(synced && !isSpectator)
  const fanGeometry = useMemo(() => handFanGeometry(state?.hand.length ?? 0, hand.width), [state?.hand.length, hand.width])
  const playing = Boolean(synced && state?.status === 'PLAYING' && now >= state.startsAt)
  const myTurn = Boolean(playing && !isSpectator && state?.currentSocketId === socketId)
  const canAct = Boolean(myTurn && !sending && state && now < state.turnDeadlineAt)
  const myWindow = Boolean(playing && !isSpectator && state?.hand.length === 1 && state.unoWindow?.socketId === socketId && now < state.unoWindow.expiresAt)
  const callSeconds = myWindow && state?.unoWindow ? Math.ceil((state.unoWindow.expiresAt - now) / 1000) : 0
  const myCalled = Boolean(state && socketId && state.unoCalledSocketIds.includes(socketId))
  const secondsLeft = state ? Math.max(0, Math.ceil((state.turnDeadlineAt - now) / 1000)) : 0
  const turnProgress = state && state.turnSeconds > 0
    ? Math.min(1, Math.max(0, (state.turnDeadlineAt - now) / (state.turnSeconds * 1000)))
    : 0
  const finished = state?.status === 'FINISHED'
  const iWon = Boolean(finished && state?.winnerSocketId === socketId && socketId)

  // room:updated can precede the ack. Release the old action as soon as its
  // effects arrive so that a delayed play ack cannot block a time-critical call.
  useLayoutEffect(() => {
    request.current = null
    setSending(false)
    setError('')
    setNotice('')
    setPendingWild(null)
  }, [room?.code, room?.matchId, socketId, synced, state?.startsAt, state?.turnDeadlineAt, state?.currentSocketId,
    state?.turnCount, state?.drawnCardId, state?.status, myCalled])

  useEffect(() => {
    setResultOpen(true)
    setShowHelp(false)
    action.setError('')
  }, [state?.startsAt, socketId, action.setError])

  useEffect(() => {
    if (!state || !synced) {
      lastSoundKey.current = null
      return
    }
    const last = state.lastAction
    const key = state.winnerSocketId ? `win:${state.winnerSocketId}` : last ? `${last.type}:${last.at}:${last.cardId ?? ''}` : ''
    const previous = lastSoundKey.current
    lastSoundKey.current = key
    if (!key || previous === null || previous === key || muted) return
    if (state.winnerSocketId) {
      if (me) playSfx(state.winnerSocketId === socketId ? skin.sfx.win : skin.sfx.lose)
      return
    }
    if (!last) return
    if (last.type === 'play') playSfx(skin.sfx.play)
    else if (last.type === 'draw') playSfx(skin.sfx.draw)
    else if (last.type === 'callUno') playSfx(skin.sfx.motCall)
    else if (last.type === 'timeout') playSfx(skin.sfx.turn)
    else if (last.type === 'unoPenalty') playSfx(skin.sfx.invalid)
  }, [state, synced, muted, skin, socketId, me])

  useEffect(() => {
    try { localStorage.setItem('uno-muted', muted ? '1' : '0') } catch { /* Session-only preference. */ }
  }, [muted])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!shaking) return
    const timer = window.setTimeout(() => setShaking(null), 520)
    return () => window.clearTimeout(timer)
  }, [shaking])

  const send = useCallback(async (payload: UnoAction) => {
    if (request.current || !socket || socket.connected === false || !room || !state || !synced) return
    const deadline = payload.type === 'callUno' ? state.unoWindow?.expiresAt : state.turnDeadlineAt
    if (!deadline || Date.now() >= deadline) return
    request.current = payload
    setSending(true)
    setError('')
    setNotice('')
    try {
      if (!muted) playSfx(skin.sfx.click)
      await lobbyClient.playUnoAction(socket, { code: room.code, matchId: room.matchId, action: payload })
    } catch (caught) {
      if (request.current === payload) setError(caught instanceof Error ? caught.message : 'Không thực hiện được hành động.')
    } finally {
      if (request.current === payload) {
        request.current = null
        setSending(false)
      }
    }
  }, [socket, synced, room, state, muted, skin])

  const playCard = useCallback((card: UnoCard, chosenColor?: UnoColor) => {
    if (isWildUnoCard(card) && !chosenColor) {
      setPendingWild(card)
      return
    }
    void send({ type: 'play', cardId: card.id, ...(chosenColor ? { chosenColor } : {}) })
  }, [send])

  const rejectCard = useCallback((card: UnoCard) => {
    if (!state || sending || finished) return
    setError('')
    setShaking(card.id)
    setNotice(invalidReason(card, state, myTurn))
    if (!muted) playSfx(skin.sfx.invalid)
  }, [state, myTurn, sending, finished, muted, skin])

  const playableIds = useMemo(() => new Set(canAct && state ? state.hand.filter(card =>
    (!state.drawnCardId || card.id === state.drawnCardId) && isPlayableUno(card, state.discardTop, state.currentColor)
  ).map(card => card.id) : []), [state, canAct])

  const onDropCard = (event: React.DragEvent) => {
    event.preventDefault()
    if (!state || !canAct) return
    const id = event.dataTransfer.getData('text/uno-card')
    const card = state.hand.find(item => item.id === id)
    if (!card) return
    if (!playableIds.has(card.id)) {
      rejectCard(card)
      return
    }
    playCard(card)
  }

  if (!room) return null
  if (!state) {
    return (
      <section className="uno-waiting" role="status">
        <h2>Đang chờ ván MỘT! bắt đầu…</h2>
        <p>Khi mọi người đã sẵn sàng, chủ phòng bấm bắt đầu để chia bài.</p>
      </section>
    )
  }

  const seats: UnoSeatState[] = state.seats
  const myIndex = seats.findIndex(seat => seat.socketId === socketId)
  const ordered = myIndex >= 0
    ? [...seats.slice(myIndex + 1), ...seats.slice(0, myIndex)]
    : seats
  const slots = seatsFor(ordered.length)
  const countdownSeconds = Math.max(0, Math.ceil((state.startsAt - now) / 1000))
  const inCountdown = !finished && now < state.startsAt
  const current = state.seats.find(seat => seat.socketId === state.currentSocketId)
  const lastText = lastActionText(state, socketId)
  const discardTop = state.discardTop
  const hint = inCountdown ? 'Đang chia bài…'
    : finished ? 'Ván đã kết thúc.'
    : sending ? 'Đang gửi…'
    : myWindow ? 'Còn 1 lá · Hô MỘT! ngay!'
    : !secondsLeft ? 'Đang chuyển lượt…'
    : !myTurn ? `Chờ ${current?.nickname ?? 'người chơi trước'} đánh bài.`
    : state.drawnCardId ? (playableIds.size ? 'Đánh lá vừa rút hoặc bỏ lượt.' : 'Lá vừa rút không hợp. Bấm Bỏ lượt.')
    : playableIds.size ? `Có ${playableIds.size} lá hợp lệ · Chọn lá có dấu ✓` : 'Không có lá hợp lệ. Hãy rút bài.'

  const ready = () => void action.run(() => action.command('room:ready', { code: room.code, ready: !me?.ready }))
  const start = () => void action.run(() => action.command('game:start', { code: room.code }))
  const leave = () => void action.run(async () => {
    const warning = leaveWarning(room, socketId)
    if (warning && !await dialog.confirm(warning)) return
    const current = useAppStore.getState().room
    if (current?.code === room.code && current.matchId === room.matchId) await action.leave(gameHubPath(room))
  })

  return (
    <section className={`uno-game uno-skin-${skin.id}`} aria-label="Bàn chơi MỘT!">
      <div
        className={`uno-felt ${inCountdown ? 'is-counting' : ''} ${myTurn ? 'is-my-turn' : ''} ${finished ? 'is-finished' : ''}`}
        data-color={state.currentColor?.toLowerCase() ?? 'wild'}
      >
        <div className="uno-felt-head">
          <span className={`uno-mode-pill ${room.settings?.mode === 'RANKED' ? 'is-ranked' : ''}`}>
            {room.settings?.mode === 'RANKED' ? 'Xếp hạng' : 'Chơi vui'}
          </span>
          <span className="uno-turn-count">Đã đánh {state.turnCount} lá</span>
          {playing && <span className={`uno-turn-timer ${secondsLeft <= 5 ? 'is-danger' : ''}`} role="timer" aria-label={`Còn ${secondsLeft} giây`}>{secondsLeft}s</span>}
          <div className="uno-felt-tools">
            <button type="button" className="uno-icon-btn" aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'} aria-pressed={muted} onClick={() => setMuted(value => !value)}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" className="uno-icon-btn" aria-label="Xem luật chơi" aria-haspopup="dialog" disabled={myWindow} onClick={() => setShowHelp(true)}>
              <HelpCircle size={17} />
            </button>
          </div>
        </div>

        <div className="uno-seats" aria-label="Người chơi quanh bàn">
          {ordered.map((seat, index) => {
            const player = room.players.find(item => item.socketId === seat.socketId)
            const isCurrent = state.currentSocketId === seat.socketId && !finished && !inCountdown
            return (
              <div key={seat.socketId} className={`uno-seat-slot uno-slot-${slots[index]}`}>
                <UnoSeatPod
                  skin={skin}
                  seat={seat}
                  player={player}
                  progress={isCurrent ? turnProgress : undefined}
                  calledUno={state.unoCalledSocketIds.includes(seat.socketId)}
                  offline={!seat.connected}
                />
              </div>
            )
          })}
        </div>

        <div className="uno-centre">
          <div className="uno-table-turn" aria-live="polite">
            {!synced ? (
              <span>{connected ? 'Đang đồng bộ bàn chơi…' : 'Đang kết nối lại…'}</span>
            ) : finished ? (
              <span>Ván đã kết thúc</span>
            ) : inCountdown ? (
              <span>Chia bài sau {countdownSeconds}s</span>
            ) : myTurn ? (
              <span className="is-self">Lượt của bạn</span>
            ) : (
              <span>Lượt của <strong>{current?.nickname ?? '…'}</strong></span>
            )}
            {state.currentColor && (
              <span className={`uno-colour-chip is-${state.currentColor.toLowerCase()}`}>
                <i aria-hidden="true" />{colorLabel(state.currentColor)}
              </span>
            )}
          </div>

          <div className="uno-piles">
            <div className="uno-pile-draw-wrap">
              <button
                type="button"
                className="uno-pile-draw"
                disabled={!canAct || Boolean(state.drawnCardId)}
                onClick={() => void send({ type: 'draw' })}
                aria-label={`Rút bài, còn ${state.drawPileCount} lá trong chồng rút`}
              >
                <span className="uno-pile-stack" aria-hidden="true">
                  <img src={skin.cardBack} alt="" draggable={false} />
                  <img src={skin.cardBack} alt="" draggable={false} />
                  <img src={skin.cardBack} alt="" draggable={false} />
                </span>
                <span className="uno-pile-label">
                  <Hand size={13} aria-hidden="true" />Rút bài
                </span>
                <span className="uno-pile-count">{state.drawPileCount}</span>
              </button>
            </div>

            <div
              className={`uno-pile-discard-wrap ${playableIds.size ? 'is-drop-target' : ''}`}
              onDragOver={event => { if (playableIds.size) event.preventDefault() }}
              onDrop={onDropCard}
            >
              <div className="uno-discard-glow" aria-hidden="true" />
              {discardTop ? (
                inCountdown ? (
                  <div key="discard-back" className="uno-discard-card">
                    <img src={skin.cardBack} alt="" aria-hidden="true" draggable={false} />
                  </div>
                ) : (
                  <div key={`${discardTop.id}-${state.turnCount}`} className="uno-discard-card">
                    <UnoCardImage skin={skin} card={discardTop} loading="eager" />
                  </div>
                )
              ) : (
                <div className="uno-discard-empty">Chưa có lá nào</div>
              )}
              <span className="uno-discard-label">
                <Sparkles size={13} aria-hidden="true" />Lá trên cùng
              </span>
            </div>
          </div>

          <div className="uno-table-meta">
            <div className="uno-direction-badge" title={state.direction === 1 ? 'Chiều xuôi kim đồng hồ' : 'Đổi chiều'}>
              <img src={state.direction === 1 ? skin.ui.directionCw : skin.ui.directionCcw} width="20" height="20" alt="" />
              <span>{state.direction === 1 ? 'Xuôi chiều' : 'Ngược chiều'}</span>
            </div>
            {lastText && !finished && (
              <p key={state.lastAction?.at} className={`uno-last-action is-${state.lastAction?.type}`} role="status">
                <span>{lastText}</span>
                {state.lastAction?.chosenColor && <span className={`uno-colour-dot is-${state.lastAction.chosenColor.toLowerCase()}`} />}
              </p>
            )}
          </div>
        </div>

        <Modal open={showHelp && !myWindow} onClose={() => setShowHelp(false)} className="uno-help-card" title="Luật nhanh">
            <ol>
              <li>Đánh lá cùng màu hoặc cùng số/ký hiệu với lá trên cùng.</li>
              <li>Sau khi rút, chỉ có thể đánh lá vừa rút nếu hợp lệ hoặc bấm Bỏ lượt.</li>
              <li>Lá đặc biệt chọn màu và rút 4 đổi được màu bất kỳ.</li>
              <li>Bỏ lượt, đổi chiều, rút 2 — không cộng dồn +2/+4.</li>
              <li>Còn 1 lá phải hô MỘT! trong 5 giây, quên phạt rút 2.</li>
            </ol>
            <button type="button" className="uno-help-close" onClick={() => setShowHelp(false)} aria-label="Đóng luật chơi">Đã hiểu</button>
        </Modal>

        {inCountdown && (
          <div className="uno-countdown" aria-live="assertive">
            <span className="uno-countdown-number">{countdownSeconds}</span>
            <span>Chia bài và chọn người đi trước…</span>
          </div>
        )}

        {error && <p className="uno-table-error" role="alert">{error}</p>}
        {/* Invalid-card notice overlays the felt instead of sitting in the
            hand dock flow, so it never pushes the board up when it appears. */}
        {notice && <p className="uno-notice" role="status">{notice}</p>}
      </div>

      {synced ? <div className={`uno-dock ${isSpectator ? 'is-spectator' : ''}`} aria-busy={sending}>
        <div className="uno-dock-self">
          {me ? (
            <UnoSelfPod
              skin={skin}
              seat={{ socketId: socketId, nickname: me.nickname, cardCount: state.hand.length, connected: connected }}
              player={me}
              progress={myTurn && !finished && !inCountdown ? turnProgress : undefined}
              calledUno={myCalled}
              offline={!connected}
            />
          ) : (
            <span className="uno-spectator-pill">Đang xem bàn</span>
          )}
        </div>

        <div className="uno-hand-area">
          {!isSpectator ? (
            <>
              <div className={`uno-hand-hint ${myWindow ? 'is-calling' : ''}`} aria-live={myWindow ? 'assertive' : 'polite'}>
                <strong>{hint}</strong>
                <span>{state.hand.length} lá trên tay{myCalled ? ' · đã hô MỘT!' : ''}</span>
              </div>
              <div className={`uno-hand-scroll ${myTurn ? 'is-active' : ''}`} ref={hand.ref}>
                <div className="uno-hand" role="group" aria-label="Tay bài của bạn">
                  {state.hand.map((card, index) => {
                    const playable = playableIds.has(card.id)
                    return (
                      <span key={card.id} className={shaking === card.id ? 'uno-hand-shake' : ''}>
                        <UnoHandCard
                          skin={skin}
                          card={card}
                          index={index}
                          total={state.hand.length}
                          geometry={fanGeometry}
                          playable={playable}
                          isDrawn={state.drawnCardId === card.id}
                          faceDown={inCountdown}
                          onPlay={playCard}
                          onInvalid={rejectCard}
                        />
                      </span>
                    )
                  })}
                  {state.hand.length === 0 && <p className="uno-hand-empty">Không còn lá nào trên tay.</p>}
                </div>
              </div>
            </>
          ) : (
            <p className="uno-spectator-note" role="status">Bạn đang xem — tay bài của người chơi được ẩn.</p>
          )}
        </div>

        {!isSpectator && (
          <div className="uno-dock-actions">
            <button
              type="button"
              className="uno-btn is-draw"
              disabled={!canAct || Boolean(state.drawnCardId)}
              onClick={() => void send({ type: 'draw' })}
            >
              <Hand size={17} aria-hidden="true" />Rút bài
            </button>
            <button
              type="button"
              className="uno-btn is-pass"
              disabled={!canAct || !state.drawnCardId}
              onClick={() => void send({ type: 'pass' })}
            >
              Bỏ lượt
            </button>
            <button
              type="button"
              className={`uno-btn is-mot ${myWindow ? 'is-calling' : ''}`}
              disabled={!myWindow || sending}
              onClick={() => void send({ type: 'callUno' })}
              aria-label="Hô MỘT!"
            >
              <img src={skin.ui.btnMot} alt="" aria-hidden="true" />
              <span>{myCalled ? 'Đã hô!' : myWindow ? `Hô MỘT! ${callSeconds}s` : 'MỘT!'}</span>
            </button>
          </div>
        )}
      </div> : <p className="uno-offline-banner" role="status">{connected ? 'Đang cập nhật tay bài…' : 'Mất kết nối — đang thử kết nối lại tới bàn chơi.'}</p>}

      {pendingWild && playableIds.has(pendingWild.id) && (
          <Modal open className="uno-colour-dialog" onClose={() => setPendingWild(null)} title="Chọn màu tiếp theo" description={`${unoCardLabel(pendingWild)} · Còn ${secondsLeft}s`}>
            <div className="uno-colour-card-preview">
              <UnoCardImage skin={skin} card={pendingWild} decorative />
            </div>
            <div className="uno-colour-grid">
              {COLOR_OPTIONS.map(option => (
                <button
                  key={option.value}
                  type="button"
                  className={`uno-colour-choice ${option.className}`}
                  aria-label={`Chọn màu ${option.label}`}
                  onClick={() => {
                    const chosen = pendingWild
                    setPendingWild(null)
                    playCard(chosen, option.value)
                  }}
                >
                  <i aria-hidden="true" />
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </button>
              ))}
            </div>
            <button type="button" className="uno-colour-cancel" onClick={() => setPendingWild(null)}>Để sau</button>
          </Modal>
      )}

      {synced && finished && resultOpen && (
        <UnoResult
          room={room}
          skin={skin}
          state={state}
          selfSocketId={socketId}
          busy={action.busy}
          error={action.error}
          onReady={ready}
          onStart={start}
          onLeave={leave}
          onDismiss={() => setResultOpen(false)}
        />
      )}

      {synced && finished && !resultOpen && (
        <button type="button" className="uno-result-reopen" onClick={() => setResultOpen(true)}>
          Xem kết quả ván {iWon ? 'thắng' : 'đấu'}
        </button>
      )}

      {synced && !isSpectator && finished && (
        <p className="sr-only" role="status">
          Ván kết thúc. {iWon ? 'Bạn thắng.' : `${state.seats.find(seat => seat.socketId === state.winnerSocketId)?.nickname ?? 'Người chơi'} thắng.`}
        </p>
      )}
    </section>
  )
}
