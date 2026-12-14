import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Clock3, UserRound, UsersRound, Volume2, VolumeX, ZoomIn } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ActiveRoom } from '@multigame/contracts'
import type { MeoAction, MeoKind, MeoView } from '@multigame/contracts/meono'
import { Avatar } from '../../components/common/Avatar'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../stores/app.store'
import { lobbyClient } from '../../lib/socket'
import { Face, hint, isCat, kinds, label } from './Cards'
import { useMeoSound } from './useMeoSound'

type TableProps = { room: ActiveRoom; state: MeoView; ready: () => void; leave: () => void; busy: boolean }

function prompt(g: MeoView, dealing: boolean) {
  if (dealing) return 'Đang xáo và chia bài…'
  const turn = g.me === g.waiting && g.me !== null
  const name = g.seats[g.waiting ?? g.current].nickname
  switch (g.phase) {
    case 'over': return `${g.seats[g.winner!].nickname} thắng!`
    case 'window': return `${g.window?.blocked ? 'Đã chặn · Có ai phản đòn?' : 'Có ai đánh Không! không?'} `
    case 'favor': return turn ? 'Chọn một lá để cho' : `Chờ ${name} cho bài`
    case 'steal': return turn ? 'Bốc một lá úp' : `${name} đang bốc bài`
    case 'kitten': return turn ? 'Bạn rút phải Mèo Nổ!' : `${name} đang gỡ bom`
    case 'place': return turn ? 'Giấu Mèo Nổ ở đâu?' : `${name} đang giấu Mèo Nổ`
    case 'turn': return `${turn ? 'Lượt của bạn' : 'Lượt của ' + name}${g.turns > 1 ? ` · Còn ${g.turns} lượt` : ''}`
  }
}

function useSecondsLeft(until: number) {
  const seconds = () => Math.max(0, Math.ceil((until - Date.now()) / 1000))
  const [remaining, setRemaining] = useState(seconds)
  useEffect(() => {
    let timer: number
    const tick = () => {
      const ms = until - Date.now()
      setRemaining(Math.max(0, Math.ceil(ms / 1000)))
      if (ms > 0) timer = window.setTimeout(tick, (ms - 1) % 1000 + 1)
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [until])
  return remaining
}

function Countdown({ until }: { until: number }) {
  const remaining = useSecondsLeft(until)
  return <span role="timer"><Clock3 />{remaining}s</span>
}

function SeatTimer({ deadline, duration }: { deadline: number; duration: number }) {
  const remaining = useSecondsLeft(deadline)
  const offset = Math.max(0, 100 * (1 - remaining / duration))
  return <>
    <svg className="mn-turn-ring" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle cx="20" cy="20" r="18" />
      <circle cx="20" cy="20" r="18" pathLength="100" strokeDasharray="100" strokeDashoffset={offset} />
    </svg>
    <span className="mn-seat-time" aria-hidden="true">{remaining}s</span>
  </>
}

export function MeoTable({ room, state: g, ready, leave, busy }: TableProps) {
  const socket = useAppStore(s => s.socket)
  const connected = useAppStore(s => s.connected)
  const account = useAppStore(s => s.account)
  const [now, setNow] = useState(Date.now)
  const [inspect, setInspect] = useState<MeoKind | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<number | null>(null)
  const lock = useRef<number | null>(null)
  const sound = useMeoSound(g)
  const member = room.players.find(p => p.socketId === socket?.id)
  const synced = connected && !!socket?.id && (g.me === null ? room.spectators?.some(s => s.socketId === socket.id) : g.seats[g.me]?.socketId === socket.id)
  const over = g.phase === 'over'
  const dealing = !over && now < g.startsAt
  const active = g.me !== null && g.seats[g.me].alive
  const locked = !synced || !active || dealing || busy || pending === g.revision || now >= g.deadline
  useEffect(() => {
    if (over) return
    const until = dealing ? g.startsAt : g.deadline
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [over, dealing, g.startsAt, g.deadline])
  useEffect(() => { setError('') }, [g.revision])

  async function send(action: MeoAction) {
    if (!socket || locked || lock.current === g.revision || Date.now() >= g.deadline) return
    lock.current = g.revision
    setPending(g.revision)
    setError('')
    sound.enable()
    try {
      await lobbyClient.command(socket, 'meono:action', { code: room.code, matchId: room.matchId, revision: g.revision, clientActionId: crypto.randomUUID(), action })
    } catch (failure) {
      if (lock.current !== g.revision) return
      setError(failure instanceof Error ? failure.message : 'Chưa gửi được lượt.')
      const fresh = await lobbyClient.command<ActiveRoom | null>(socket, 'state:sync', {}).catch(() => null)
      const current = useAppStore.getState()
      if (fresh?.meoState && current.socket === socket && current.room?.matchId === room.matchId && fresh.matchId === room.matchId &&
        (fresh.version ?? 0) >= (current.room?.version ?? 0)) current.set({ room: fresh })
    } finally {
      if (lock.current === g.revision) { lock.current = null; setPending(null) }
    }
  }
  const discard = g.phase === 'kitten' || g.phase === 'place' || g.last === 'exploded' ? 'exploding-kitten' : g.top
  const duration = g.phase === 'turn' ? room.settings?.turnSeconds || 30 : 15
  return <section className="mn-table" aria-label="Bàn chơi Mèo Nổ">
    <div className="mn-layout">
    <aside className="mn-people" aria-label="Người chơi tại bàn">
    <h2><UsersRound /> Người chơi · {g.seats.length}</h2>
    <div className="mn-seats" aria-label="Các ghế">
      {g.seats.map((s, i) => {
        const player = room.players.find(p => p.socketId === s.socketId)
        return <div key={i} className={`mn-seat${s.alive ? '' : ' mn-out'}`} aria-current={!over && (g.waiting ?? g.current) === i || undefined}>
          <span className="mn-player-avatar">
            <Avatar name={s.nickname} src={i === g.me ? account?.avatarUrl ?? player?.avatarPath : player?.avatarPath} fallback={<UserRound />} />
          </span>
          <span className="mn-player-info"><strong title={s.nickname}>{i === g.me ? 'Bạn' : s.nickname}</strong><small>{s.bot && <span>Bot · </span>}{s.place ? `Hạng ${s.place}` : player?.connected === false ? 'Mất kết nối' : `${s.cards} lá`}</small></span>
          {!dealing && !over && g.waiting === i && <SeatTimer key={g.deadline} deadline={g.deadline} duration={duration} />}
        </div>
      })}
    </div>
    <div className="mn-updates mn-tools">
      <button aria-label={sound.muted ? 'Bật âm thanh' : 'Tắt âm thanh'} onClick={sound.toggle}>{sound.muted ? <VolumeX /> : <Volume2 />}</button>
      {error ? <p role="alert">{error}</p> : <p className="mn-event" aria-live="polite" title={g.log.at(-1)}>{g.log.at(-1)}</p>}
    </div>
    </aside>
    <div className="mn-board-space"><div className="mn-stage">
      <div className="mn-turn" role="status"><strong title={prompt(g, dealing)}>{prompt(g, dealing)}</strong>{!over && <Countdown key={dealing ? g.startsAt : g.deadline} until={dealing ? g.startsAt : g.deadline} />}</div>
      <div className={`mn-piles${dealing ? ' mn-deal' : ''}`}>
        <button className="mn-pile" aria-label={`Rút bài, còn ${g.deck} lá`} disabled={locked || g.phase !== 'turn' || g.current !== g.me} onClick={() => void send({ t: 'draw' })}>
          <Face /><strong>Rút bài · {g.deck}</strong>
        </button>
        <button className="mn-pile" key={g.revision} data-move={g.last} disabled={!discard} onClick={() => discard && setInspect(discard)}>
          {discard ? <Face kind={discard} /> : <span className="mn-empty">🐾</span>}
          <strong>{g.window ? 'Đang chờ' : 'Chồng bỏ'} {discard && <ZoomIn />}</strong>
        </button>
      </div>
    </div></div>
    {!synced ? <p role="status">Đang đồng bộ lại bàn…</p> : over ? <div className="mn-end">
      <h2>{g.winner === g.me ? 'Bạn sống sót cuối cùng!' : `${g.seats[g.winner!].nickname} sống sót cuối cùng!`}</h2>
      <div className="mn-tools">
        {member && room.players.length >= 2 && <button className="mn-hot" disabled={busy} onClick={ready}>{member.ready ? 'Hủy chơi lại' : 'Chơi lại'}</button>}
        <button disabled={busy} onClick={leave}>Về sảnh Mèo Nổ</button><Link to="/history?game=MEONO">Lịch sử trận</Link>
      </div>
    </div> : !active ? <p className="mn-watch">{member ? 'Bạn đã bị loại. Tiếp tục xem đến cuối ván nhé!' : 'Đang xem bàn · Bài trên tay được ẩn'}</p> :
      <Hand g={g} dealing={dealing} locked={locked} send={send} inspect={setInspect} />}
    </div>
    {inspect && <Modal open title={label(inspect)} className="mn-zoom" onClose={() => setInspect(null)}>
      <Face kind={inspect} /><p>{hint(inspect)}</p>
    </Modal>}
  </section>
}

function HandStrip({ g, locked, dealing, selection, pick, inspect }: {
  g: MeoView; locked: boolean; dealing: boolean; selection: number[]; pick: (id: number, kind: MeoKind) => void; inspect: (kind: MeoKind) => void
}) {
  const hand = useRef<HTMLDivElement>(null)
  const lastTap = useRef<{ id: number; at: number } | null>(null)
  const tap = (id: number, kind: MeoKind) => {
    const now = Date.now()
    if (!locked && !dealing && lastTap.current?.id === id && now - lastTap.current.at < 350) {
      lastTap.current = null
      inspect(kind)
      return
    }
    lastTap.current = { id, at: now }
    pick(id, kind)
  }
  const [capacity, setCapacity] = useState(8)
  const [page, setPage] = useState(0)
  useLayoutEffect(() => {
    const element = hand.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const gap = parseFloat(getComputedStyle(element).columnGap)
      const card = Math.min(height * 664 / 1024, 192)
      // Allow a small shrink to fit a complete row, especially two cards on phones.
      setCapacity(Math.max(2, Math.floor((width + gap) / (card * .92 + gap))))
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [])
  const pages = Math.max(1, Math.ceil(g.hand.length / capacity))
  const current = Math.min(page, pages - 1)
  return <div className="mn-hand-strip">
    <button aria-label="Nhóm bài trước" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft /></button>
    <div className={`mn-hand${dealing ? ' mn-dealing' : ''}`} ref={hand} role="group" aria-label="Tay bài của bạn">
      {g.hand.map((c, i) => <button key={c.id} hidden={Math.floor(i / capacity) !== current} disabled={locked}
        aria-label={dealing ? 'Đang chia bài' : label(c.kind)} aria-pressed={selection.includes(c.id)}
        style={dealing ? { animationDelay: `${i * 100}ms` } : undefined} onClick={() => tap(c.id, c.kind)}
        onDoubleClick={e => { e.preventDefault(); if (!locked && !dealing) inspect(c.kind) }}>
        <Face kind={dealing ? null : c.kind} />
      </button>)}
    </div>
    <button aria-label="Nhóm bài tiếp theo" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}><ChevronRight /></button>
    {pages > 1 && <small className="mn-page" aria-live="polite">{current + 1}/{pages}</small>}
  </div>
}

function Hand({ g, locked, dealing, send, inspect }: { g: MeoView; locked: boolean; dealing: boolean; send: (move: MeoAction) => void; inspect: (kind: MeoKind) => void }) {
  const [revision, reset] = useState(g.revision)
  const [selection, select] = useState<number[]>([])
  const [target, choose] = useState<number | undefined>()
  const [named, name] = useState<MeoKind>('defuse')
  const [index, position] = useState(0)
  const [preview, show] = useState(g.peek.length > 0)
  if (revision !== g.revision) {
    reset(g.revision)
    select([])
    choose(undefined)
    name('defuse')
    position(0)
    show(g.peek.length > 0)
  }
  const kind = g.hand.find(c => selection.includes(c.id))?.kind
  const mine = g.waiting === g.me
  const turn = mine && g.phase === 'turn'
  const giving = mine && g.phase === 'favor'
  const needsTarget = turn && !!kind && (kind === 'favor' || isCat(kind))
  const legal = kind && (giving || (turn && (isCat(kind) ? selection.length >= 2 : kind !== 'defuse' && kind !== 'nope')))
  const nope = g.hand.find(c => c.kind === 'nope')
  const defuse = g.hand.find(c => c.kind === 'defuse')
  const targets = g.seats.map((s, id) => ({ ...s, id })).filter(s => s.alive && s.id !== g.me && s.cards)
  const pick = (id: number, next: MeoKind) => {
    if (locked) return
    if (selection.includes(id)) select(selection.filter(c => c !== id))
    else if (turn && next === kind && isCat(kind) && selection.length < 3) select([...selection, id])
    else { select([id]); choose(undefined) }
  }
  const play = () => {
    if (giving) send({ t: 'give', card: selection[0] })
    else send({ t: 'play', cards: selection, ...(needsTarget && { target }), ...(selection.length === 3 && { named }) })
  }
  return <div className="mn-hand-area">
    {preview && <Modal open title="Chỉ bạn thấy · Theo thứ tự rút" onClose={() => show(false)}>
      <div className="mn-peek">{g.peek.map((k, i) => <div key={i}><Face kind={k} />{i + 1}. {label(k)}</div>)}</div>
      <button className="mn-hot" onClick={() => show(false)}>Đã nhớ</button>
    </Modal>}
    <div className="mn-hand-head">
    <div className="mn-guide mn-tools">
      <strong>{kind ? label(kind) : `${g.hand.length} lá trên tay`}</strong>
      <p>{kind ? `${hint(kind)} Nhấn đúp vào lá để xem lớn.` : dealing ? 'Đang chia bài…' : giving ? 'Chọn một lá để cho' : 'Chọn lá để đánh · Nhấn đúp vào lá để xem lớn'}</p>
    </div>
    <div className="mn-tools mn-actions">
      {g.peek.length > 0 && <button aria-label="Xem lại các lá đầu" title="Xem lại các lá đầu" onClick={() => show(true)}><ZoomIn /></button>}
      {g.window && (nope ? <button disabled={locked} className="mn-hot" onClick={() => send({ t: 'nope', id: g.window!.id, card: nope.id })}>Đánh Không!</button> : <span>Đang chờ phản đòn…</span>)}
      {mine && g.phase === 'kitten' && defuse && <button disabled={locked} className="mn-hot" onClick={() => send({ t: 'defuse', card: defuse.id })}>Dùng Gỡ Bom</button>}
      {mine && g.phase === 'place' && <>
        <label>Vị trí bí mật<select value={index} onChange={e => position(Number(e.target.value))}>
          {Array.from({ length: g.deck + 1 }, (_, i) => <option key={i} value={i}>{i === 0 ? 'Trên cùng' : i === g.deck ? 'Dưới đáy' : `Thứ ${i + 1} từ trên`}</option>)}
        </select></label><button disabled={locked} className="mn-hot" onClick={() => send({ t: 'place', index })}>Giấu Mèo Nổ</button>
      </>}
      {mine && g.victim !== undefined && <>
        <label>Lá úp<select value={index} onChange={e => position(Number(e.target.value))}>{Array.from({ length: g.seats[g.victim].cards }, (_, i) => <option key={i} value={i}>Lá {i + 1}</option>)}</select></label>
        <button className="mn-hot" disabled={locked} onClick={() => send({ t: 'pick', index })}>Bốc lá úp</button>
      </>}
      {needsTarget && (!targets.length ? <span>Không có đối thủ còn bài.</span> : <label>Đối thủ<select value={target ?? ''} onChange={e => choose(e.target.value === '' ? undefined : Number(e.target.value))}>
        <option value="">Chọn người</option>{targets.map(s => <option value={s.id} key={s.id}>{s.nickname}</option>)}
      </select></label>)}
      {selection.length === 3 && <label>Gọi tên<select value={named} onChange={e => name(e.target.value as MeoKind)}>{kinds.filter(k => k !== 'exploding-kitten').map(k => <option value={k} key={k}>{label(k)}</option>)}</select></label>}
      {(turn || giving) && <button className="mn-hot" disabled={locked || !legal || (needsTarget && target === undefined)} onClick={play}>{giving ? 'Xác nhận cho bài' : selection.length > 1 ? `Đánh bộ ${selection.length}` : 'Đánh bài'}</button>}
      {turn && <button disabled={locked} onClick={() => send({ t: 'draw' })}>Rút và kết thúc lượt</button>}
    </div>
    </div>
    <HandStrip g={g} dealing={dealing} locked={locked} selection={selection} pick={pick} inspect={inspect} />
  </div>
}
