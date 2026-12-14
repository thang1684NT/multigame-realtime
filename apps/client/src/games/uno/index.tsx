import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Droplets, Hand, HelpCircle, Redo2, ShieldAlert, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useAppStore } from '../../stores/app.store'
import { lobbyClient } from '../../lib/socket'
import { useInventory } from '../../features/cosmetics/hooks/useCosmetics'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'
import { useDialog } from '../../components/ui/DialogProvider'
import { gameHubPath } from '../../lib/game-navigation'
import type { UnoAction, UnoCard, UnoColor, UnoPublicState, UnoSeat as UnoSeatState } from '@multigame/contracts/uno'
import {
  isPlayableUno,
  isWildUnoCard,
  resolveUnoSkin,
  unoCardLabel
} from './skin'
import { UnoCardImage, UnoHandCard, handFanGeometry } from './UnoCard'
import { UnoSelfPod, UnoSeatPod, colorLabel, seatsFor } from './UnoSeat'
import { UnoResult } from './UnoResult'
import './uno.css'

const COLOR_OPTIONS: Array<{ value: UnoColor; label: string; className: string; hint: string }> = [
  { value: 'RED', label: 'Đỏ', className: 'is-red', hint: 'Nóng bỏng tay' },
  { value: 'YELLOW', label: 'Vàng', className: 'is-yellow', hint: 'Chói lóa' },
  { value: 'GREEN', label: 'Xanh lá', className: 'is-green', hint: 'Mát rượi' },
  { value: 'BLUE', label: 'Xanh dương', className: 'is-blue', hint: 'Lạnh sống lưng' }
]

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    /* One update per second is enough for the 30s ring (CSS interpolates the
       sweep) and the whole-second countdowns, and halves table re-renders. */
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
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

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(820)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setWidth(element.clientWidth || 820)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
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
  const [muted, setMuted] = useState(() => localStorage.getItem('uno-muted') === '1')
  const [showHelp, setShowHelp] = useState(false)
  const [resultOpen, setResultOpen] = useState(true)
  const [shaking, setShaking] = useState<string | null>(null)
  const lastSoundKey = useRef('')
  const resultMatch = useRef<number | null>(null)
  const now = useNow(Boolean(state && state.status === 'PLAYING'))
  const hand = useElementWidth<HTMLDivElement>()
  const fanGeometry = useMemo(() => handFanGeometry(state?.hand.length ?? 0, hand.width), [state?.hand.length, hand.width])

  const me = room?.players.find(player => player.socketId === socketId)
  const isSpectator = !me
  const myTurn = Boolean(state && state.currentSocketId === socketId && state.status === 'PLAYING')
  const myWindow = Boolean(state?.unoWindow && state.unoWindow.socketId === socketId && now < state.unoWindow.expiresAt)
  const myCalled = Boolean(state && socketId && state.unoCalledSocketIds.includes(socketId))
  const secondsLeft = state ? Math.max(0, Math.ceil((state.turnDeadlineAt - now) / 1000)) : 0
  const turnProgress = state && state.turnSeconds > 0
    ? Math.min(1, Math.max(0, (state.turnDeadlineAt - now) / (state.turnSeconds * 1000)))
    : 0
  const finished = state?.status === 'FINISHED'
  const iWon = Boolean(finished && state?.winnerSocketId === socketId && socketId)

  useEffect(() => {
    if (!state) return
    if (resultMatch.current !== state.startsAt) {
      resultMatch.current = state.startsAt
      setResultOpen(true)
      setNotice('')
      setPendingWild(null)
    }
  }, [state?.startsAt, state])

  useEffect(() => {
    if (!state) return
    const last = state.lastAction
    const key = last ? `${last.type}:${last.at}:${last.cardId ?? ''}` : state.winnerSocketId ? `win:${state.winnerSocketId}` : ''
    if (!key || key === lastSoundKey.current) return
    lastSoundKey.current = key
    if (muted) return
    if (state.winnerSocketId) {
      playSfx(state.winnerSocketId === socketId ? skin.sfx.win : skin.sfx.lose)
      return
    }
    if (!last) return
    if (last.type === 'play') playSfx(skin.sfx.play)
    else if (last.type === 'draw') playSfx(skin.sfx.draw)
    else if (last.type === 'callUno') playSfx(skin.sfx.motCall)
    else if (last.type === 'timeout') playSfx(skin.sfx.turn)
    else if (last.type === 'unoPenalty') playSfx(skin.sfx.invalid)
  }, [state, muted, skin, socketId])

  useEffect(() => {
    localStorage.setItem('uno-muted', muted ? '1' : '0')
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
    if (!socket || !connected || !room) {
      setError('Mất kết nối tới máy chủ. Đang thử kết nối lại…')
      return
    }
    setError('')
    try {
      playSfx(skin.sfx.click)
      await lobbyClient.playUnoAction(socket, { code: room.code, action: payload })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không thực hiện được hành động.')
    }
  }, [socket, connected, room, skin])

  const playCard = useCallback((card: UnoCard, chosenColor?: UnoColor) => {
    if (isWildUnoCard(card) && !chosenColor) {
      setPendingWild(card)
      return
    }
    void send({ type: 'play', cardId: card.id, ...(chosenColor ? { chosenColor } : {}) })
  }, [send])

  const rejectCard = useCallback((card: UnoCard) => {
    setShaking(card.id)
    setNotice(invalidReason(card, state!, myTurn))
    if (!muted) playSfx(skin.sfx.invalid)
  }, [state, myTurn, muted, skin])

  const onDropCard = (event: React.DragEvent) => {
    event.preventDefault()
    if (!state || isSpectator) return
    const id = event.dataTransfer.getData('text/uno-card')
    const card = state.hand.find(item => item.id === id)
    if (!card) return
    const playable = myTurn && isPlayableUno(card, state.discardTop, state.currentColor) &&
      (!state.drawnCardId || card.id === state.drawnCardId)
    if (!playable) {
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
  const inCountdown = now < state.startsAt
  const current = state.seats.find(seat => seat.socketId === state.currentSocketId)
  const lastText = lastActionText(state, socketId)
  const callSplash = state.lastAction?.type === 'callUno' && now - state.lastAction.at < 1600
  const penaltySplash = state.lastAction?.type === 'unoPenalty' && now - state.lastAction.at < 2200
  const discardTop = state.discardTop

  const ready = () => void action.run(() => action.command('room:ready', { code: room.code, ready: !me?.ready }))
  const start = () => void action.run(() => action.command('game:start', { code: room.code }))
  const leave = () => void action.run(async () => {
    if (await dialog.confirm('Rời bàn MỘT!? Ván của bạn có thể bị xử thua.')) await action.leave(gameHubPath(room))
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
          <span className="uno-turn-count">Lượt {state.turnCount + 1}</span>
          <div className="uno-felt-tools">
            <button type="button" className="uno-icon-btn" aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'} aria-pressed={muted} onClick={() => setMuted(value => !value)}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" className="uno-icon-btn" aria-label="Xem luật chơi" aria-pressed={showHelp} onClick={() => setShowHelp(value => !value)}>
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
                  secondsLeft={isCurrent ? secondsLeft : undefined}
                  calledUno={state.unoCalledSocketIds.includes(seat.socketId)}
                  offline={!seat.connected}
                />
              </div>
            )
          })}
        </div>

        <div className="uno-centre">
          <div className="uno-table-turn" aria-live="polite">
            {finished ? (
              <span>Ván đã kết thúc</span>
            ) : inCountdown ? (
              <span>Chia bài sau {countdownSeconds}s</span>
            ) : myTurn ? (
              <span className="is-self">Lượt của bạn{state.drawnCardId ? ' · đánh lá vừa rút' : ''}</span>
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
                disabled={!myTurn || Boolean(state.drawnCardId) || finished || inCountdown || isSpectator}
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
              className={`uno-pile-discard-wrap ${myTurn && !finished ? 'is-drop-target' : ''}`}
              onDragOver={event => { if (myTurn && !finished) event.preventDefault() }}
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
              {state.direction === 1 ? <ArrowRight size={17} aria-hidden="true" /> : <Redo2 size={17} aria-hidden="true" />}
              <span>{state.direction === 1 ? 'Xuôi chiều' : 'Ngược chiều'}</span>
            </div>
            {lastText && !finished && (
              <p key={state.lastAction?.at} className="uno-last-action" aria-live="polite">
                {lastText}
                {state.lastAction?.chosenColor && <span className={`uno-colour-dot is-${state.lastAction.chosenColor.toLowerCase()}`} />}
              </p>
            )}
          </div>
        </div>

        {callSplash && (
          <div className="uno-call-splash" aria-live="assertive">
            <img src={skin.ui.bubbleMot} alt="" aria-hidden="true" />
            <span>MỘT! Kịp rồi!</span>
          </div>
        )}
        {penaltySplash && (
          <div className="uno-penalty-splash" role="alert">
            <ShieldAlert size={18} />Quên hô MỘT! · phạt rút 2 lá
          </div>
        )}

        {showHelp && (
          <div className="uno-help-card" role="note">
            <h3>Luật nhanh</h3>
            <ol>
              <li>Đánh lá cùng màu hoặc cùng số/ký hiệu với lá trên cùng.</li>
              <li>Lá đặc biệt chọn màu và rút 4 đổi được màu bất kỳ.</li>
              <li>Bỏ lượt, đổi chiều, rút 2 — không cộng dồn +2/+4.</li>
              <li>Còn 1 lá phải hô MỘT! trong 5 giây, quên phạt rút 2.</li>
            </ol>
            <button type="button" className="uno-help-close" onClick={() => setShowHelp(false)} aria-label="Đóng luật chơi">Đã hiểu</button>
          </div>
        )}

        {inCountdown && (
          <div className="uno-countdown" aria-live="assertive">
            <span className="uno-countdown-number">{countdownSeconds}</span>
            <span>Chia bài và chọn người đi trước…</span>
          </div>
        )}

        {error && <p className="uno-table-error" role="alert">{error}</p>}
        {/* Invalid-card notice overlays the felt instead of sitting in the
            hand dock flow, so it never pushes the board up when it appears. */}
        {notice && <p className="uno-notice" role="status"><Droplets size={14} aria-hidden="true" />{notice}</p>}
      </div>

      <div className="uno-dock">
        <div className="uno-dock-self">
          {me ? (
            <UnoSelfPod
              skin={skin}
              seat={{ socketId: socketId, nickname: me.nickname, cardCount: state.hand.length, connected: connected }}
              player={me}
              progress={myTurn && !finished && !inCountdown ? turnProgress : undefined}
              secondsLeft={myTurn ? secondsLeft : undefined}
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
              <div className="uno-hand-hint" aria-live="polite">
                {inCountdown ? 'Đang chia bài…'
                  : finished ? 'Ván đã kết thúc — bấm chơi lại để vào ván mới.'
                  : !connected ? 'Đang kết nối lại…'
                  : myTurn ? (state.drawnCardId ? 'Đánh lá vừa rút hoặc bỏ lượt.' : 'Chọn một lá hợp lệ để đánh.')
                  : `Chờ ${current?.nickname ?? 'người chơi trước'} đánh bài.`}
                <span>{state.hand.length} lá trên tay{myCalled ? ' · đã hô MỘT!' : ''}</span>
              </div>
              <div className={`uno-hand-scroll ${myTurn ? 'is-active' : ''}`} ref={hand.ref}>
                <div className="uno-hand" role="group" aria-label="Tay bài của bạn">
                  {state.hand.map((card, index) => {
                    const playable = myTurn && !finished && !inCountdown && isPlayableUno(card, state.discardTop, state.currentColor) &&
                      (!state.drawnCardId || card.id === state.drawnCardId)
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
              disabled={!myTurn || Boolean(state.drawnCardId) || finished || inCountdown}
              onClick={() => void send({ type: 'draw' })}
            >
              <Hand size={17} aria-hidden="true" />Rút bài
            </button>
            <button
              type="button"
              className="uno-btn is-pass"
              disabled={!myTurn || !state.drawnCardId || finished}
              onClick={() => void send({ type: 'pass' })}
            >
              Bỏ lượt
            </button>
            <button
              type="button"
              className={`uno-btn is-mot ${myWindow ? 'is-calling' : ''}`}
              disabled={!myWindow}
              onClick={() => void send({ type: 'callUno' })}
              aria-label="Hô MỘT!"
            >
              <img src={skin.ui.btnMot} alt="" aria-hidden="true" />
              <span>{myCalled ? 'Đã hô!' : myWindow ? 'Hô MỘT!' : 'MỘT!'}</span>
            </button>
          </div>
        )}
      </div>

      {pendingWild && (
        <div className="uno-colour-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPendingWild(null) }}>
          <div className="uno-colour-dialog" role="dialog" aria-modal="true" aria-labelledby="uno-colour-title">
            <span className="uno-colour-eyebrow">Lá đặc biệt</span>
            <h2 id="uno-colour-title">Chọn màu tiếp theo</h2>
            <div className="uno-colour-card-preview">
              <UnoCardImage skin={skin} card={pendingWild} decorative />
            </div>
            <div className="uno-colour-grid">
              {COLOR_OPTIONS.map(option => (
                <button
                  key={option.value}
                  type="button"
                  autoFocus={option.value === 'RED'}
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
          </div>
        </div>
      )}

      {finished && resultOpen && (
        <UnoResult
          room={room}
          skin={skin}
          state={state}
          selfSocketId={socketId}
          busy={action.busy}
          onReady={ready}
          onStart={start}
          onLeave={leave}
          onDismiss={() => setResultOpen(false)}
        />
      )}

      {finished && !resultOpen && (
        <button type="button" className="uno-result-reopen" onClick={() => setResultOpen(true)}>
          Xem kết quả ván {iWon ? 'thắng' : 'đấu'}
        </button>
      )}

      {!connected && (
        <p className="uno-offline-banner" role="status">Mất kết nối — đang thử kết nối lại tới bàn chơi.</p>
      )}
      {action.error && <p className="uno-table-error is-dock" role="alert">{action.error}</p>}
      {!isSpectator && finished && (
        <p className="sr-only" role="status">
          Ván kết thúc. {iWon ? 'Bạn thắng.' : `${state.seats.find(seat => seat.socketId === state.winnerSocketId)?.nickname ?? 'Người chơi'} thắng.`}
        </p>
      )}
    </section>
  )
}
