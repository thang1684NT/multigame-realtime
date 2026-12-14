import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Bot, Dices, LockKeyhole, PawPrint, Plus, ScanLine, UsersRound } from 'lucide-react'
import { useAppStore } from '../../stores/app.store'
import { useLobbyStore } from '../lobby/stores/lobby.store'
import { useRoomActions } from '../room/hooks/useRoomActions'
import { enterRoom } from '../../lib/game-navigation'
import PublicRoomList from '../lobby/components/PublicRoomList'
import { Face, Guide } from '../../games/meono/Cards'
import { BotOptions, type Difficulty } from '../../games/meono/BotOptions'
import { MeoBotMascot } from './MeoBotMascot'
import '../../games/meono/meono.css'

export default function MeoHub() {
  const { connected, account, rooms, room, connectionError } = useAppStore()
  const { setDialog, setQueue } = useLobbyStore()
  const nav = useNavigate()
  const action = useRoomActions()
  const [help, setHelp] = useState(false)
  const [difficulty, setDifficulty] = useState<Difficulty>('medium')
  const [count, setCount] = useState(1)
  const disabled = !connected || !account || !!room || action.busy
  const create = () => setDialog({ kind: 'create', game: 'MEONO', visibility: 'PUBLIC' })
  const practice = () => void action.run(async () => {
    if (!account) return
    await action.create({ name: 'Hội mèo máy', game: 'MEONO', nickname: account.displayName,
      visibility: 'PRIVATE', settings: { mode: 'CASUAL', botPractice: true } })
    const code = useAppStore.getState().room?.code
    for (let i = 0; i < count && code && useAppStore.getState().room?.code === code; i++)
      await action.command('room:bot', { code, difficulty })
  })
  const quick = () => void action.run(async () => {
    const result = await action.command<{ waiting: boolean; code?: string }>('matchmaking:join', { game: 'MEONO', mode: 'CASUAL' })
    const matched = useAppStore.getState().room
    if (result.waiting && !matched) setQueue({ game: 'MEONO', mode: 'CASUAL', since: Date.now() })
    else if (matched && matched.code === result.code) enterRoom(nav, matched)
  })
  return <section className="mn mn-hub">
    <h1 className="sr-only">Mèo Nổ</h1>
    {room && <Link className="resume-banner" to={'/rooms/' + room.code}>Trở lại phòng · {room.name} →</Link>}
    {action.error && <p role="alert">{action.error}</p>}
    <div className="mn-columns">
      <section className="mn-paper mn-human">
        <div className="mn-spread">
          <div><h2><UsersRound /> Chơi cùng bạn</h2><p>2–5 người · Miễn phí</p></div>
          <div className="mn-fan" aria-hidden="true"><Face kind="rainbow-ralphing-cat" /><Face kind="beard-cat" /><Face kind="hairy-potato-cat" /></div>
        </div>
        <div className="mn-tools mn-start">
          <button className="mn-hot" disabled={disabled} onClick={quick}><Dices />Ghép nhanh</button>
          <button disabled={disabled} onClick={create}><Plus />Tạo phòng</button>
          <button disabled={disabled} onClick={() => setDialog({ kind: 'join' })}><ScanLine />Nhập mã</button>
          <button onClick={() => setHelp(true)}><BookOpen />Luật chơi<span className="sr-only"> và 13 loại bài</span></button>
        </div>
      </section>
      <section className="mn-paper mn-practice">
        <div className="mn-spread">
          <h2><Bot /> Hội mèo máy</h2>
          <MeoBotMascot difficulty={difficulty} />
        </div>
        <BotOptions difficulty={difficulty} change={setDifficulty} />
        <div className="mn-bot-start">
          <label>Số bot<select value={count} onChange={e => setCount(Number(e.target.value))}>{[1,2,3,4].map(n => <option value={n} key={n}>{n} bot</option>)}</select></label>
          <button className="mn-hot" disabled={disabled} onClick={practice}><PawPrint />{action.busy ? 'Đang chuẩn bị…' : 'Đấu với bot'}</button>
        </div>
      </section>
    </div>
    <section className="mn-paper mn-public">
      <div className="mn-spread">
        <h2><UsersRound /> Bàn công khai</h2>
        <button onClick={() => setDialog({ kind: 'create', game: 'MEONO', visibility: 'PRIVATE' })} disabled={disabled}><LockKeyhole />Mở bàn riêng</button>
      </div>
      <div className="mn-rooms"><PublicRoomList rooms={rooms.filter(r => r.game === 'MEONO')} limit={200}
        connected={connected} connectionError={connectionError} busy={!!room || action.busy} emptyMessage="Chưa có bàn mở. Rủ bạn vào chơi nhé!"
        onCreate={room ? undefined : create} onJoinRoom={(code, password, spectator) => setDialog({ kind: 'join', code, password, spectator })} /></div>
    </section>
    {help && <Guide close={() => setHelp(false)} />}
  </section>
}
