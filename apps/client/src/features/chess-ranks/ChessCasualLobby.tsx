import { CHESS_POOLS, CHESS_RANKS, chessRank, type ChessCasualClock, type ChessPool } from '@multigame/contracts/chess'
import { Bot, Plus, ScanLine, Search, Settings2, Swords, UsersRound } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Field, Input } from '../../components/ui/Field'
import { useAppStore } from '../../stores/app.store'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { RankBadge } from './RankBadge'

export function ChessCasualLobby({ canStart, busy, onQueue, onCreate, onJoin }: {
  canStart: boolean; busy: boolean
  onQueue: (clock: ChessCasualClock) => void
  onCreate: (clock: ChessCasualClock) => void
  onJoin: () => void
}) {
  const [params, setParams] = useSearchParams(), action = useRoomActions()
  const account = useAppStore(state => state.account)
  const set = (key: string, value: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set(key, value); return next }, { replace: true })
  const selectedClock = params.get('clock') ?? 'RAPID'
  const custom = selectedClock === 'CUSTOM'
  const preset = CHESS_POOLS[selectedClock as ChessPool] ?? CHESS_POOLS.RAPID
  const clock: ChessCasualClock = {
    timeSeconds: custom ? Number(params.get('minutes') ?? 10) * 60 : preset.seconds,
    increment: custom ? Number(params.get('increment') ?? 0) : preset.increment,
    turnSeconds: Number(params.get('turn') ?? 60)
  }
  const validClock = Number.isInteger(clock.timeSeconds) && clock.timeSeconds >= 30 && clock.timeSeconds <= 3600 &&
    Number.isInteger(clock.increment) && clock.increment >= 0 && clock.increment <= 60 &&
    Number.isInteger(clock.turnSeconds) && clock.turnSeconds >= 10 && clock.turnSeconds <= 300
  const botKey = params.get('bot') ?? 'silver'
  const selectedRank = CHESS_RANKS.find(rank => rank.key === botKey) ?? CHESS_RANKS[1]
  const botElo = botKey === 'custom' ? Number(params.get('elo') ?? 1000) : Math.max(500, selectedRank.min)
  const validBot = Number.isInteger(botElo) && botElo >= 500 && botElo <= 3000
  const rank = chessRank(botElo)
  const available = canStart && validClock && !busy && !action.busy
  const practice = () => void action.run(async () => {
    if (!available || !validBot) return
    await action.create({ game: 'CHESS', name: `Cờ vua · ${rank.label}`, nickname: account?.username || account?.displayName || 'Người chơi', visibility: 'PRIVATE', settings: { mode: 'CASUAL', ...clock } })
    const room = useAppStore.getState().room
    if (!room) throw new Error('Chưa tạo được phòng luyện tập.')
    await action.command('room:bot', { code: room.code, elo: botElo })
    await action.command('game:start', { code: room.code })
  })
  return <div className="chess-casual-lobby">
    <div className="chess-casual-arena">
      <section className="chess-casual-card chess-casual-human" aria-labelledby="casual-human-title">
        <header className="ranked-card-heading"><h2 id="casual-human-title"><UsersRound size={23} />Đấu với người</h2><span className="ranked-pool-tag">Chơi vui</span></header>
        <fieldset className="casual-clock-cards">
          <legend>Thể thức</legend>
          {(Object.keys(CHESS_POOLS) as ChessPool[]).map(key => <label key={key} className={selectedClock === key ? 'selected' : ''}>
            <input type="radio" name="casual-clock" value={key} checked={selectedClock === key} onChange={() => set('clock', key)} />
            <strong>{CHESS_POOLS[key].clock}</strong><span>{CHESS_POOLS[key].label}</span>
          </label>)}
          <label className={custom ? 'selected' : ''}><input type="radio" name="casual-clock" value="CUSTOM" checked={custom} onChange={() => set('clock', 'CUSTOM')} /><Settings2 size={22} /><span>Tùy chỉnh</span></label>
        </fieldset>
        <div className="casual-clock-settings">
          {custom && <>
            <Field id="casual-minutes" label="Phút mỗi bên"><Input id="casual-minutes" type="number" min={0.5} max={60} step={0.5} value={params.get('minutes') ?? '10'} onChange={event => set('minutes', event.target.value)} /></Field>
            <Field id="casual-increment" label="Cộng giây"><Input id="casual-increment" type="number" min={0} max={60} value={params.get('increment') ?? '0'} onChange={event => set('increment', event.target.value)} /></Field>
          </>}
          <Field id="casual-turn" label="Giây mỗi lượt"><Input id="casual-turn" type="number" min={10} max={300} value={params.get('turn') ?? '60'} onChange={event => set('turn', event.target.value)} /></Field>
        </div>
        {!validClock && <p className="field-error" role="alert">Chọn 0,5–60 phút, cộng 0–60 giây và 10–300 giây mỗi lượt.</p>}
        <Button className="casual-primary-action" disabled={!available} busy={busy} onClick={() => onQueue(clock)}><Search size={18} />Chơi ngay<Swords size={18} /></Button>
        <div className="casual-room-actions"><Button variant="secondary" disabled={!validClock} onClick={() => onCreate(clock)}><Plus size={17} />Tạo phòng</Button><Button variant="secondary" onClick={onJoin}><ScanLine size={17} />Nhập mã</Button></div>
      </section>
      <section className={`chess-casual-card chess-casual-bot rank-${rank.key}`} aria-labelledby="casual-bot-title">
        <header className="ranked-card-heading"><h2 id="casual-bot-title"><Bot size={23} />Đấu với máy</h2><span className="ranked-pool-tag">Không tính Elo</span></header>
        <div className="casual-bot-preview"><RankBadge rating={botElo} featured /><div><span>Trình độ đối thủ</span><strong>{botElo} Elo</strong><small>{clock.timeSeconds / 60}+{clock.increment} · {clock.turnSeconds}s / lượt</small></div></div>
        <fieldset className="casual-bot-levels"><legend>Chọn hạng đối thủ</legend>
          {CHESS_RANKS.map(level => <label key={level.key} className={botKey === level.key ? 'selected' : ''}>
            <input type="radio" name="casual-bot-level" value={level.key} checked={botKey === level.key} onChange={() => set('bot', level.key)} />
            <span>{level.label}</span><small>{Math.max(500, level.min)} Elo</small>
          </label>)}
          <label className={botKey === 'custom' ? 'selected' : ''}><input type="radio" name="casual-bot-level" value="custom" checked={botKey === 'custom'} onChange={() => set('bot', 'custom')} /><span>Tùy chỉnh</span><Settings2 size={15} /></label>
        </fieldset>
        {botKey === 'custom' && <Field id="casual-bot-elo" label="Elo đối thủ (500–3000)"><Input id="casual-bot-elo" type="number" min={500} max={3000} step={100} value={params.get('elo') ?? '1000'} onChange={event => set('elo', event.target.value)} /></Field>}
        {!validBot && <p className="field-error" role="alert">Elo đối thủ cần nằm trong khoảng 500–3000.</p>}
        <Button className="casual-primary-action" disabled={!available || !validBot} busy={action.busy} onClick={practice}><Bot size={18} />Đấu AI</Button>
        {action.error && <p className="field-error" role="alert">{action.error}</p>}
      </section>
    </div>
  </div>
}
