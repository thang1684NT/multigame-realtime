import { ArrowRight, ArrowUpRight, ChartNoAxesColumnIncreasing, Crown, LockKeyhole, LogIn, Swords, Timer, TrendingUp, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { XIANGQI_RANKS, XIANGQI_VARIANTS, xiangqiRank, type XiangqiRating, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { Button } from '../../components/ui/Button'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import { XiangqiRankBadge, XiangqiRankGuide } from './XiangqiRank'
import { XiangqiPiece } from '../../games/xiangqi/XiangqiPiece'

export function XiangqiRankedLobby({ variant, onVariantChange, ratings, guest, loading, error, onRetry, canQueue, busy, inRoom, connected, onQueue }: {
  variant: XiangqiVariant; onVariantChange: (value: XiangqiVariant) => void; ratings?: XiangqiRating[]
  guest: boolean; loading: boolean; error: boolean; onRetry: () => void
  canQueue: boolean; busy: boolean; inRoom: boolean; connected: boolean; onQueue: () => void
}) {
  const rating = ratings?.find(row => row.variant === variant), elo = rating?.rating ?? 800, placed = rating?.placementPlayed ?? 0
  const provisional = placed < 10, rank = xiangqiRank(elo), next = XIANGQI_RANKS[XIANGQI_RANKS.indexOf(rank) + 1]
  const progress = provisional ? placed * 10 : next ? (elo - rank.min) / (next.min - rank.min) * 100 : 100
  const played = rating?.played ?? 0, winRate = played ? Math.round((rating?.wins ?? 0) / played * 100) : 0, statsReady = !loading && !error
  return <div className="xq-ranked-lobby">
    <div className="xq-ranked-arena">
      <section className="xq-ranked-identity" aria-label={'Hạng ' + XIANGQI_VARIANTS[variant].label}>
        <div className="xq-ranked-card-heading"><h2><Crown size={25} aria-hidden="true" />Hạng của bạn</h2><span className="xq-ranked-tag">{XIANGQI_VARIANTS[variant].label} · 20+0</span></div>
        {loading ? <Loading label="Đang tải Elo…" /> : error ? <ErrorState message="Chưa tải được Elo cờ tướng." retry={onRetry} /> : <div className="xq-ranked-identity-main">
          <XiangqiRankBadge rating={elo} placementPlayed={placed} featured />
          <div className="xq-ranked-rating-copy"><span className="xq-ranked-rating-label"><ChartNoAxesColumnIncreasing size={20} />Elo hiện tại</span><div className="xq-ranked-elo"><strong>{elo}</strong><span>{provisional ? 'Phân hạng' : rank.label}</span></div><div className="xq-ranked-progress"><div><span>{provisional ? `${placed} / 10 trận` : next ? `Tiến tới ${next.label}` : 'Bậc cao nhất'}</span><strong>{provisional ? 'Tạm thời' : next ? `${next.min} Elo` : 'Kỳ Vương'}</strong></div><progress value={progress} max={100} aria-label={provisional ? 'Tiến trình phân hạng' : 'Tiến trình lên hạng'} /></div></div>
        </div>}
      </section>
      <section className="xq-ranked-play" aria-label="Bắt đầu trận xếp hạng"><div className="xq-ranked-play-heading"><h2><Swords size={24} />Đấu đơn</h2><h3>Sẵn sàng khai cuộc?</h3><span aria-hidden="true">1 <small>VS</small> 1</span></div>
        <fieldset className="xq-ranked-variants"><legend className="sr-only">Biến thể cờ tướng</legend>{(['OPEN', 'HIDDEN'] as const).map(key => <label key={key} className={`xq-ranked-variant ${variant === key ? 'selected' : ''}`}><input type="radio" name="ranked-xiangqi-variant" value={key} checked={variant === key} onChange={() => onVariantChange(key)} /><XiangqiPiece color="r" role={key === 'OPEN' ? 'K' : null} className="xq-variant-piece" /><strong>{XIANGQI_VARIANTS[key].label}</strong><span><Timer size={13} />20+0 · 60s / nước</span></label>)}</fieldset>
      </section>
      <dl className="xq-ranked-stats" aria-label={'Thống kê ' + XIANGQI_VARIANTS[variant].label}><div><dt><Trophy size={22} />Số ván đã đấu</dt><dd>{statsReady ? played : '—'}</dd></div><div><dt><ChartNoAxesColumnIncreasing size={22} />Tỷ lệ thắng</dt><dd>{statsReady && played ? winRate + '%' : '—'}</dd></div><div><dt><TrendingUp size={22} />Đỉnh Elo</dt><dd>{statsReady ? rating?.peakRating ?? 800 : '—'}</dd></div></dl>
      <div className="xq-ranked-launch"><Button busy={busy} disabled={guest || !canQueue || loading || error} onClick={onQueue}>{guest ? <LockKeyhole size={21} /> : <Swords size={21} />}<span>Tìm trận xếp hạng</span><ArrowRight size={19} /></Button><span>{guest ? <Link to="/login"><LogIn size={17} />Đăng nhập để đấu xếp hạng</Link> : inRoom ? 'Rời phòng hiện tại để bắt đầu trận mới.' : !connected ? 'Đang kết nối máy chủ…' : <><i />Sẵn sàng cho ván đấu tiếp theo</>}</span></div>
    </div>
    <div className="xq-ranked-links"><XiangqiRankGuide /><Link to={'/leaderboard?game=XIANGQI&variant=' + variant}><Trophy size={16} />Bảng xếp hạng<ArrowUpRight size={15} /></Link></div>
  </div>
}
