import { XIANGQI_CLOCKS, XIANGQI_RANKS, XIANGQI_VARIANTS, xiangqiRank, type XiangqiCasualClock, type XiangqiClockPreset, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { Bot, Plus, ScanLine, Search, SlidersHorizontal, UsersRound } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { XiangqiPiece } from '../../games/xiangqi/XiangqiPiece'
import { useAppStore } from '../../stores/app.store'
import { XiangqiBotMascot } from './XiangqiBotMascot'
import { XiangqiClockPicker } from './XiangqiClockPicker'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import { useRoomActions } from '../room/hooks/useRoomActions'

export function XiangqiCasualLobby({ canStart, busy, variant, onVariantChange, onQueue }: {
  canStart: boolean; busy: boolean; variant: XiangqiVariant
  onVariantChange: (variant: XiangqiVariant) => void
  onQueue: (clock: XiangqiCasualClock) => void
}) {
  const [params, setParams] = useSearchParams(), action = useRoomActions()
  const { account, rooms, connected, connectionError } = useAppStore()
  const set = (key: string, value: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set(key, value); return next }, { replace: true })
  const requestedClock = params.get('clock') ?? 'LONG'
  const selectedClock: XiangqiClockPreset | 'CUSTOM' = requestedClock === 'CUSTOM' ? 'CUSTOM' : requestedClock in XIANGQI_CLOCKS ? requestedClock as XiangqiClockPreset : 'LONG'
  const custom = selectedClock === 'CUSTOM', preset = XIANGQI_CLOCKS[selectedClock as XiangqiClockPreset] ?? XIANGQI_CLOCKS.LONG
  const clock: XiangqiCasualClock = {
    timeSeconds: custom ? Number(params.get('minutes') ?? 20) * 60 : preset.seconds,
    increment: custom ? Number(params.get('increment') ?? 0) : preset.increment,
    turnSeconds: Number(params.get('turn') ?? 60)
  }
  const validClock = Number.isInteger(clock.timeSeconds) && clock.timeSeconds >= 30 && clock.timeSeconds <= 3600 &&
    Number.isInteger(clock.increment) && clock.increment >= 0 && clock.increment <= 60 &&
    Number.isInteger(clock.turnSeconds) && clock.turnSeconds >= 10 && clock.turnSeconds <= 300
  const botKey = params.get('bot') ?? 'xq-expert'
  const selectedRank = XIANGQI_RANKS.find(rank => rank.key === botKey) ?? XIANGQI_RANKS[2]
  const botElo = botKey === 'custom' ? Number(params.get('elo') ?? 1000) : Math.max(500, selectedRank.min)
  const validBot = Number.isInteger(botElo) && botElo >= 500 && botElo <= 3000
  const available = canStart && validClock && !busy && !action.busy
  const setDialog = useLobbyStore(state => state.setDialog)
  const create = () => setDialog({ kind: 'create', game: 'XIANGQI', mode: 'CASUAL', variant, visibility: 'PUBLIC', clock })
  const practice = () => void action.run(async () => {
    if (!available || !validBot) return
    await action.create({ game: 'XIANGQI', name: `${XIANGQI_VARIANTS[variant].label} · ${xiangqiRank(botElo).label}`, nickname: account?.username || account?.displayName || 'Kỳ thủ', visibility: 'PRIVATE', settings: { mode: 'CASUAL', xiangqiVariant: variant, ...clock } })
    const room = useAppStore.getState().room
    if (!room) throw new Error('Chưa tạo được phòng luyện tập.')
    await action.command('room:bot', { code: room.code, elo: botElo })
    await action.command('game:start', { code: room.code })
  })
  return <div className="xq-casual-layout">
    <section className="xq-casual-card xq-casual-human" aria-labelledby="xq-play-title">
      <header className="xq-casual-heading"><h2 id="xq-play-title"><UsersRound size={20} />Đấu với người</h2><span className="xq-casual-tag">Chơi vui</span></header>
      <fieldset className="xq-casual-variants">
        <legend>Chế độ cờ tướng</legend>
        <div>{(['OPEN', 'HIDDEN'] as const).map(key => <label key={key} className={`xq-casual-variant ${variant === key ? 'selected' : ''}`}>
          <input type="radio" name="casual-xiangqi-variant" value={key} checked={variant === key} onChange={() => onVariantChange(key)} aria-label={XIANGQI_VARIANTS[key].label} />
          <XiangqiPiece color="r" role={key === 'OPEN' ? 'K' : null} /><span>{XIANGQI_VARIANTS[key].label}</span>
        </label>)}</div>
      </fieldset>
      <XiangqiClockPicker value={selectedClock} onChange={value => set('clock', value)} />
      <div className="xq-casual-options">
        <Field id="xq-casual-turn" label="Giây mỗi lượt"><Input id="xq-casual-turn" type="number" min={10} max={300} value={params.get('turn') ?? '60'} onChange={event => set('turn', event.target.value)} /></Field>
        <Button variant="secondary" className="xq-casual-custom" aria-expanded={custom} aria-controls="xq-casual-clock-settings" onClick={() => set('clock', custom ? 'LONG' : 'CUSTOM')}><SlidersHorizontal size={16} />Tùy chỉnh</Button>
      </div>
      {custom && <div className="xq-casual-clock-settings" id="xq-casual-clock-settings">
        <Field id="xq-casual-minutes" label="Phút mỗi bên"><Input id="xq-casual-minutes" type="number" min={0.5} max={60} step={0.5} value={params.get('minutes') ?? '20'} onChange={event => set('minutes', event.target.value)} /></Field>
        <Field id="xq-casual-increment" label="Cộng giây"><Input id="xq-casual-increment" type="number" min={0} max={60} value={params.get('increment') ?? '0'} onChange={event => set('increment', event.target.value)} /></Field>
      </div>}
      {!validClock && <p className="field-error" role="alert">Chọn 0,5–60 phút, cộng 0–60 giây và 10–300 giây mỗi lượt.</p>}
      <div className="xq-casual-actions">
        <Button className="xq-casual-primary" busy={busy} disabled={!available} onClick={() => onQueue(clock)}><Search size={16} />Chơi ngay</Button>
        <Button variant="secondary" disabled={!validClock} onClick={create}><Plus size={16} />Tạo phòng</Button>
        <Button variant="secondary" onClick={() => setDialog({ kind: 'join' })}><ScanLine size={16} />Nhập mã</Button>
      </div>
    </section>
    <section className="xq-casual-card xq-casual-bot" aria-labelledby="xq-practice-title">
      <header className="xq-casual-heading"><h2 id="xq-practice-title"><Bot size={20} />Đấu với máy</h2><span className="xq-casual-tag">Không tính Elo</span></header>
      <XiangqiBotMascot />
      <Field id="xq-casual-bot" label="Hạng đối thủ"><Select id="xq-casual-bot" value={botKey} onChange={event => set('bot', event.target.value)}>
        {XIANGQI_RANKS.map(rank => <option key={rank.key} value={rank.key}>{rank.label} · {Math.max(500, rank.min)} Elo</option>)}
        <option value="custom">Tùy chỉnh Elo</option>
      </Select></Field>
      {botKey === 'custom' && <Field id="xq-casual-elo" label="Elo đối thủ (500–3000)"><Input id="xq-casual-elo" type="number" min={500} max={3000} step={100} value={params.get('elo') ?? '1000'} onChange={event => set('elo', event.target.value)} /></Field>}
      {!validBot && <p className="field-error" role="alert">Elo đối thủ cần nằm trong khoảng 500–3000.</p>}
      <p className="xq-casual-summary">{XIANGQI_VARIANTS[variant].label} · {clock.timeSeconds / 60}+{clock.increment} · {clock.turnSeconds}s / lượt</p>
      <Button className="xq-casual-primary" busy={action.busy} disabled={!available || !validBot} onClick={practice}><Bot size={18} />Đấu AI</Button>
      {action.error && <p className="field-error" role="alert">{action.error}</p>}
    </section>
    <section className="xq-casual-card xq-casual-rooms" aria-labelledby="xq-rooms-title">
      <div className="section-heading"><h2 id="xq-rooms-title">Phòng chung</h2></div>
      <div className="room-preview-list hub-room-list"><PublicRoomList rooms={rooms.filter(room => room.game === 'XIANGQI' && room.mode !== 'RANKED')} connected={connected} connectionError={connectionError} limit={8} emptyMessage="Chưa có phòng Cờ tướng nào đang mở." onCreate={validClock ? create : undefined} onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })} /></div>
    </section>
  </div>
}
