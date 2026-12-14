import { CHESS_RANKS, chessRank, type ChessCasualClock } from '@multigame/contracts/chess'
import { Bot, Plus, ScanLine, Search, UsersRound } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { useAppStore } from '../../stores/app.store'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { CasualClockPicker } from '../game-hub/components/CasualClockPicker'
import { useCasualClock } from '../game-hub/hooks/useCasualClock'
import { ChessBotMascot } from './ChessBotMascot'

export function ChessCasualLobby({ canStart, busy, onQueue, onCreate, onJoin, clockFilter, onClockFilterChange }: {
  canStart: boolean; busy: boolean
  onQueue: (clock: ChessCasualClock) => void
  onCreate: (clock: ChessCasualClock) => void
  onJoin: () => void
  clockFilter?: string | null
  onClockFilterChange?: (value: string | null) => void
}) {
  const { params, set, selectedClock, custom, clock, validClock } = useCasualClock(), action = useRoomActions()
  const account = useAppStore(state => state.account)
  const botKey = params.get('bot') ?? 'silver'
  const selectedRank = CHESS_RANKS.find(rank => rank.key === botKey) ?? CHESS_RANKS[1]
  const botElo = botKey === 'custom' ? Number(params.get('elo') ?? 1000) : Math.max(500, selectedRank.min)
  const validBot = Number.isInteger(botElo) && botElo >= 500 && botElo <= 3000
  const rank = chessRank(botElo)
  const available = canStart && validClock && !busy && !action.busy
  const practice = () => void action.run(async () => {
    if (!available || !validBot) return
    await action.create({ game: 'CHESS', name: `Cờ vua · ${rank.label}`, nickname: account?.username || account?.displayName || 'Người chơi', visibility: 'PRIVATE', settings: { mode: 'CASUAL', botPractice: true, ...clock } })
    const room = useAppStore.getState().room
    if (!room) throw new Error('Chưa tạo được phòng luyện tập.')
    await action.command('room:bot', { code: room.code, elo: botElo })
    await action.command('room:ready', { code: room.code, ready: true })
  })
  return <div className="chess-casual-lobby">
    <div className="ranked-arena chess-casual-arena">
      <section className="ranked-identity chess-casual-card chess-casual-human" aria-labelledby="casual-human-title">
        <header className="ranked-card-heading"><h2 id="casual-human-title"><UsersRound size={20} />Đấu với người</h2><span className="ranked-pool-tag">Chơi vui</span></header>
        <div className="casual-filter-row">
          <span>Lọc bàn theo thể thức:</span>
          <button type="button" className={`casual-filter-chip ${(clockFilter ?? null) === null ? 'active' : ''}`} aria-pressed={(clockFilter ?? null) === null} onClick={() => onClockFilterChange?.(null)}>Tất cả</button>
        </div>
        <CasualClockPicker game="chess" value={selectedClock} onChange={value => { set('clock', value); onClockFilterChange?.(value) }} />
        {custom && <div className="casual-clock-settings" id="casual-clock-settings">
            <Field id="casual-minutes" label="Phút mỗi bên"><Input id="casual-minutes" type="number" min={0.5} max={90} step={0.5} value={params.get('minutes') ?? '20'} onChange={event => set('minutes', event.target.value)} /></Field>
            <Field id="casual-increment" label="Cộng giây"><Input id="casual-increment" type="number" min={0} max={60} value={params.get('increment') ?? '0'} onChange={event => set('increment', event.target.value)} /></Field>
            <Field id="casual-turn" label="Giới hạn mỗi nước (giây, 0 = tắt)"><Input id="casual-turn" type="number" min={0} max={300} value={params.get('turn') ?? '0'} onChange={event => set('turn', event.target.value)} /></Field>
        </div>}
        {!validClock && <p className="field-error" role="alert">Chọn 0,5–90 phút, cộng 0–60 giây; giới hạn mỗi nước là 0 (tắt) hoặc 10–300 giây.</p>}
        <p className="casual-clock-summary">{clock.turnSeconds > 0 ? `Tối đa ${clock.turnSeconds} giây/nước` : 'Không giới hạn mỗi nước'}</p>
        <div className="casual-room-actions"><Button className="casual-primary-action" disabled={!available} busy={busy} onClick={() => onQueue(clock)}><Search size={16} />Chơi ngay</Button><Button variant="secondary" disabled={!validClock} onClick={() => onCreate(clock)}><Plus size={16} />Tạo phòng</Button><Button variant="secondary" onClick={onJoin}><ScanLine size={16} />Nhập mã</Button></div>
      </section>
      <section className={`ranked-play-panel chess-casual-card chess-casual-bot rank-${rank.key}`} aria-labelledby="casual-bot-title">
        <header className="ranked-card-heading"><h2 id="casual-bot-title"><Bot size={20} />Đấu với máy</h2><span className="ranked-pool-tag">Luyện tập miễn phí</span></header>
        <ChessBotMascot />
        <Field id="casual-bot-level" label="Hạng đối thủ"><Select id="casual-bot-level" value={botKey} onChange={event => set('bot', event.target.value)}>
          {CHESS_RANKS.map(level => <option key={level.key} value={level.key}>{level.label}</option>)}
          <option value="custom">Tùy chỉnh độ mạnh</option>
        </Select></Field>
        {botKey === 'custom' && <Field id="casual-bot-elo" label="Độ mạnh đối thủ (500–3000)"><Input id="casual-bot-elo" type="number" min={500} max={3000} step={100} value={params.get('elo') ?? '1000'} onChange={event => set('elo', event.target.value)} /></Field>}
        {!validBot && <p className="field-error" role="alert">Độ mạnh đối thủ cần nằm trong khoảng 500–3000.</p>}
        <p className="casual-clock-summary">Đồng hồ chung: {clock.timeSeconds / 60}+{clock.increment}{clock.turnSeconds > 0 ? ` · ${clock.turnSeconds} giây/nước` : ''}</p>
        <Button className="casual-primary-action" disabled={!available || !validBot} busy={action.busy} onClick={practice}><Bot size={18} />Đấu AI</Button>
        {action.error && <p className="field-error" role="alert">{action.error}</p>}
      </section>
    </div>
  </div>
}
