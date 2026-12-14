import { XIANGQI_RANKS, XIANGQI_VARIANTS, xiangqiRank, type XiangqiCasualClock, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { Bot, Plus, ScanLine, Search, UsersRound } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { XiangqiPiece } from '../../games/xiangqi/XiangqiPiece'
import { useState } from 'react'
import { CASUAL_CLOCKS, type CasualClockPreset } from '@multigame/contracts/clocks'
import { useAppStore } from '../../stores/app.store'
import { formatCompactCoins, XU_STAKE_PRESETS } from '../xu/hooks'
import { XiangqiBotMascot } from './XiangqiBotMascot'
import { XiangqiClockPicker } from './XiangqiClockPicker'
import { useCasualClock } from '../game-hub/hooks/useCasualClock'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import { useRoomActions } from '../room/hooks/useRoomActions'

export function XiangqiCasualLobby({ canStart, busy, variant, onVariantChange, onQueue }: {
  canStart: boolean; busy: boolean; variant: XiangqiVariant
  onVariantChange: (variant: XiangqiVariant) => void
  onQueue: (clock: XiangqiCasualClock, xuStake: number) => void
}) {
  const [queueStake, setQueueStake] = useState(200)
  const [stakeFilter, setStakeFilter] = useState<number | null>(null)
  const [clockFilter, setClockFilter] = useState<string | null>(null)
  const { params, set, selectedClock, custom, clock, validClock } = useCasualClock(), action = useRoomActions()
  const { account, rooms, connected, connectionError } = useAppStore()
  const botKey = params.get('bot') ?? 'xq-expert'
  const selectedRank = XIANGQI_RANKS.find(rank => rank.key === botKey) ?? XIANGQI_RANKS[2]
  const botElo = botKey === 'custom' ? Number(params.get('elo') ?? 1000) : Math.max(500, selectedRank.min)
  const validBot = Number.isInteger(botElo) && botElo >= 500 && botElo <= 3000
  const available = canStart && validClock && !busy && !action.busy
  const setDialog = useLobbyStore(state => state.setDialog)
  const create = () => setDialog({ kind: 'create', game: 'XIANGQI', mode: 'CASUAL', variant, visibility: 'PUBLIC', clock, xuStake: queueStake })
  const matchesClockFilter = (room: { timeSeconds?: number; increment?: number; turnSeconds?: number }) => {
    if (!clockFilter) return true
    const presets = Object.values(CASUAL_CLOCKS) as Array<{ seconds: number; increment: number; turnSeconds?: number }>
    const matches = (preset: { seconds: number; increment: number; turnSeconds?: number }) =>
      preset.seconds === room.timeSeconds && preset.increment === (room.increment ?? 0) && (preset.turnSeconds ?? 0) === (room.turnSeconds ?? 0)
    return clockFilter === 'CUSTOM' ? !presets.some(matches) : matches(CASUAL_CLOCKS[clockFilter as CasualClockPreset])
  }
  const practice = () => void action.run(async () => {
    if (!available || !validBot) return
    await action.create({ game: 'XIANGQI', name: `${XIANGQI_VARIANTS[variant].label} · ${xiangqiRank(botElo).label}`, nickname: account?.username || account?.displayName || 'Kỳ thủ', visibility: 'PRIVATE', settings: { mode: 'CASUAL', botPractice: true, xiangqiVariant: variant, ...clock } })
    const room = useAppStore.getState().room
    if (!room) throw new Error('Chưa tạo được phòng luyện tập.')
    await action.command('room:bot', { code: room.code, elo: botElo })
    await action.command('room:ready', { code: room.code, ready: true })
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
      <div className="casual-filter-row">
        <span>Lọc bàn theo thể thức:</span>
        <button type="button" className={`casual-filter-chip ${clockFilter === null ? 'active' : ''}`} aria-pressed={clockFilter === null} onClick={() => setClockFilter(null)}>Tất cả</button>
      </div>
      <XiangqiClockPicker value={selectedClock} onChange={value => { set('clock', value); setClockFilter(value) }} />
      <div className="casual-stake-row" role="group" aria-label="Tiền cược Xu">
        <span>Tiền cược:</span>
        <button type="button" className={stakeFilter === null ? 'active' : ''} aria-pressed={stakeFilter === null} onClick={() => setStakeFilter(null)}>Tất cả</button>
        {XU_STAKE_PRESETS.map(value => (
          <button key={value} type="button" className={queueStake === value && stakeFilter === value ? 'active' : ''} aria-pressed={stakeFilter === value} onClick={() => { setQueueStake(value); setStakeFilter(value) }}>{formatCompactCoins(value)} Xu</button>
        ))}
      </div>
      {custom && <div className="xq-casual-clock-settings" id="xq-casual-clock-settings">
        <Field id="xq-casual-minutes" label="Phút mỗi bên"><Input id="xq-casual-minutes" type="number" min={0.5} max={90} step={0.5} value={params.get('minutes') ?? '20'} onChange={event => set('minutes', event.target.value)} /></Field>
        <Field id="xq-casual-increment" label="Cộng giây"><Input id="xq-casual-increment" type="number" min={0} max={60} value={params.get('increment') ?? '0'} onChange={event => set('increment', event.target.value)} /></Field>
        <Field id="xq-casual-turn" label="Giới hạn mỗi nước (giây, 0 = tắt)"><Input id="xq-casual-turn" type="number" min={0} max={300} value={params.get('turn') ?? '0'} onChange={event => set('turn', event.target.value)} /></Field>
      </div>}
      {!validClock && <p className="field-error" role="alert">Chọn 0,5–90 phút, cộng 0–60 giây; giới hạn mỗi nước là 0 (tắt) hoặc 10–300 giây.</p>}
      <p className="xq-casual-summary">Cược {formatCompactCoins(queueStake)} Xu/người · {clock.turnSeconds > 0 ? `Tối đa ${clock.turnSeconds} giây/nước` : 'Không giới hạn mỗi nước'}</p>
      <div className="xq-casual-actions">
        <Button className="xq-casual-primary" busy={busy} disabled={!available} onClick={() => onQueue(clock, queueStake)}><Search size={16} />Chơi ngay</Button>
        <Button variant="secondary" disabled={!validClock} onClick={create}><Plus size={16} />Tạo phòng</Button>
        <Button variant="secondary" onClick={() => setDialog({ kind: 'join' })}><ScanLine size={16} />Nhập mã</Button>
      </div>
    </section>
    <section className="xq-casual-card xq-casual-bot" aria-labelledby="xq-practice-title">
      <header className="xq-casual-heading"><h2 id="xq-practice-title"><Bot size={20} />Đấu với máy</h2><span className="xq-casual-tag">Luyện tập miễn phí</span></header>
      <XiangqiBotMascot />
      <Field id="xq-casual-bot" label="Hạng đối thủ"><Select id="xq-casual-bot" value={botKey} onChange={event => set('bot', event.target.value)}>
        {XIANGQI_RANKS.map(rank => <option key={rank.key} value={rank.key}>{rank.label}</option>)}
        <option value="custom">Tùy chỉnh độ mạnh</option>
      </Select></Field>
      {botKey === 'custom' && <Field id="xq-casual-elo" label="Độ mạnh đối thủ (500–3000)"><Input id="xq-casual-elo" type="number" min={500} max={3000} step={100} value={params.get('elo') ?? '1000'} onChange={event => set('elo', event.target.value)} /></Field>}
      {!validBot && <p className="field-error" role="alert">Độ mạnh đối thủ cần nằm trong khoảng 500–3000.</p>}
      <p className="xq-casual-summary">{XIANGQI_VARIANTS[variant].label} · {clock.timeSeconds / 60}+{clock.increment}{clock.turnSeconds > 0 ? ` · ${clock.turnSeconds} giây/nước` : ''}</p>
      <Button className="xq-casual-primary" busy={action.busy} disabled={!available || !validBot} onClick={practice}><Bot size={18} />Đấu AI</Button>
      {action.error && <p className="field-error" role="alert">{action.error}</p>}
    </section>
    <section className="xq-casual-card xq-casual-rooms" aria-labelledby="xq-rooms-title">
      <div className="section-heading"><h2 id="xq-rooms-title">Phòng chung</h2></div>
      <div className="room-preview-list hub-room-list"><PublicRoomList rooms={rooms.filter(room => room.game === 'XIANGQI' && room.mode !== 'RANKED' && matchesClockFilter(room) && (stakeFilter === null || room.xuStake === stakeFilter))} connected={connected} connectionError={connectionError} limit={24} emptyMessage="Chưa có phòng Cờ tướng nào khớp bộ lọc. Hãy bỏ lọc hoặc tạo phòng đầu tiên." onCreate={validClock ? create : undefined} onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })} /></div>
    </section>
  </div>
}
