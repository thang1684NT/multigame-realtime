import type { PlayerProgress } from '@multigame/contracts'
import { Award, Flame, CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useVietnamDayRefresh } from '../../../hooks/useVietnamDayRefresh'
import '../../../styles/journey.css'

export function ProgressPanel() {
  useVietnamDayRefresh()
  const progress = useApiQuery<PlayerProgress>('progress', '/me/progress')
  const [selected, select] = useState('')
  if (progress.isPending) return <Loading />
  if (progress.error) return <ErrorState message={progress.error.message} retry={() => void progress.refetch()} />
  const { xp, title, level, played, wins, days, games, best, current } = progress.data
  const active = days.find(day => day.date === selected) ?? days[days.length - 1]
  const dayLabel = (day: typeof active) => `${day.date.split('-').reverse().join('/')} · ${day.played} trận`
  return <div className="journey">
    <div className="journey-hero">
      <header><Award /><h2>Hành trình của bạn</h2></header>
      <div><strong>Cấp {level} · {title}</strong><b>{xp.toLocaleString('vi-VN')} XP</b></div>
      <progress aria-label={`Tiến độ lên cấp ${level + 1}`} value={xp % 100} max={100} />
      <p>Còn {100 - xp % 100} XP để lên cấp {level + 1}. Mỗi trận +10 XP, thắng thêm 5 XP, mỗi thành tích +25 XP.</p>
    </div>
    <div className="journey-stats">
      <div><small>Trận đã chơi</small><strong>{played}</strong></div>
      <div><small>Tỉ lệ thắng</small><strong>{played ? `${Math.round(wins / played * 100)}%` : '—'}</strong></div>
      <div><small>Chuỗi hiện tại</small><strong><Flame size={18} /> {current} ngày</strong></div>
    </div>
    <section aria-labelledby="calendar-heading">
      <header><CalendarDays size={18} /><h3 id="calendar-heading">28 ngày gần đây</h3></header>
      <p>Chuỗi dài nhất trong kỳ là {best} ngày. Chơi xong ít nhất một trận mỗi ngày để nối dài chuỗi.</p>
      <div className="journey-days">{days.map(day => <button key={day.date} type="button"
        data-count={Math.min(3, day.played)} aria-pressed={active.date === day.date}
        aria-label={dayLabel(day)} title={dayLabel(day)} onClick={() => select(day.date)}>
        {Number(day.date.slice(-2))}
      </button>)}</div>
      <p aria-live="polite">{dayLabel(active)} · Giờ Việt Nam</p>
    </section>
    {!played ? <EmptyState title="Chưa có trận hoàn thành" description="Chơi ván đầu tiên để nhận XP." />
      : <section aria-label="Thống kê theo trò chơi">{games.filter(g => g.played).map(g => <div className="journey-game" key={g.game}>
        <strong>{GAME_META[g.game].name}</strong><span>{g.wins} thắng · {g.draws} hòa · {g.losses} thua</span>
      </div>)}</section>}
    <footer><Link className="btn primary" to="/wallet">Nhiệm vụ hôm nay</Link>
      <Link className="btn secondary" to="/history">Lịch sử trận</Link></footer>
  </div>
}
