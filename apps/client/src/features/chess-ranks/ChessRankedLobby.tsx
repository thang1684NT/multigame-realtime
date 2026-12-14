import { ArrowRight, ArrowUpRight, ChartNoAxesColumnIncreasing, Crown, LockKeyhole, LogIn, Swords, TrendingUp, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CHESS_POOLS, CHESS_RANKS, chessRank, type ChessPool, type ChessRating } from '@multigame/contracts/chess'
import { Button } from '../../components/ui/Button'
import { ErrorState, Loading } from '../../components/feedback/Feedback'
import { ChessRankGuide } from './ChessRankPanel'
import { RankBadge } from './RankBadge'
import { ChessPoolPicker } from './ChessPoolPicker'

export function ChessRankedLobby({ pool, onPoolChange, ratings, legacyRating, guest, loading, error, onRetry, canQueue, busy, inRoom, connected, onQueue }: {
  pool: ChessPool
  onPoolChange: (pool: ChessPool) => void
  ratings?: ChessRating[]
  legacyRating?: number
  guest: boolean
  loading: boolean
  error: boolean
  onRetry: () => void
  canQueue: boolean
  busy: boolean
  inRoom: boolean
  connected: boolean
  onQueue: () => void
}) {
  const rating = ratings?.find(row => row.pool === pool)
  const elo = rating?.rating ?? 800
  const placed = rating?.placementPlayed ?? 0
  const provisional = placed < 10
  const rank = chessRank(elo)
  const next = CHESS_RANKS[CHESS_RANKS.indexOf(rank) + 1]
  const progress = provisional ? placed * 10 : next ? (elo - rank.min) / (next.min - rank.min) * 100 : 100
  const selectedPool = CHESS_POOLS[pool]
  const wins = rating?.wins ?? 0
  const played = rating?.played ?? 0
  const winRate = played ? Math.round(wins / played * 100) : 0
  const statsReady = !loading && !error

  return <div className="ranked-lobby">
    <div className="ranked-arena">
      <section className={`ranked-identity rank-${provisional ? 'unrated' : rank.key}`} aria-label={`Hạng ${selectedPool.label}`}>
        <div className="ranked-card-heading"><h2><Crown size={25} aria-hidden="true" /> Hạng của bạn</h2><span className="ranked-pool-tag">{selectedPool.label} <span aria-hidden="true">·</span> {selectedPool.clock}</span></div>
        {loading ? <Loading label="Đang tải Elo…" /> : error ? <ErrorState message="Chưa tải được Elo cờ vua." retry={onRetry} /> : <>
          <div className="ranked-identity-main">
            <div className="ranked-crest-stage">
              {provisional && <span className="ranked-crest-orbit" aria-hidden="true" />}
              <RankBadge rating={elo} placementPlayed={placed} featured />
            </div>
            <div className="ranked-rating-copy">
              <span className="ranked-rating-label"><ChartNoAxesColumnIncreasing size={20} aria-hidden="true" /> Elo hiện tại</span>
              <div className="ranked-elo"><strong>{elo}</strong><span className="ranked-rating-status">{provisional ? 'Phân hạng' : rank.label}</span></div>
              <div className="ranked-progress-block">
                <div className="ranked-progress-label"><span>{provisional ? `${placed} / 10 trận` : next ? `Tiến tới ${next.label}` : 'Bậc cao nhất'}</span><strong>{provisional ? 'Tạm thời' : next ? `${next.min} Elo` : 'Tinh anh'}</strong></div>
                <progress value={progress} max={100} aria-label={provisional ? 'Tiến trình phân hạng' : 'Tiến trình lên hạng'} />
              </div>
              {!guest && !ratings?.length && legacyRating !== undefined && <p className="ranked-legacy-rating">Elo cũ: <strong>{legacyRating}</strong> · Phân hạng riêng từng thể thức.</p>}
            </div>
          </div>
        </>}
      </section>

      <section className="ranked-play-panel" aria-label="Bắt đầu trận xếp hạng">
        <div className="ranked-play-heading">
          <h2><Swords size={24} aria-hidden="true" /> Đấu đơn</h2>
          <h3>Sẵn sàng khai cuộc?</h3>
          <span className="ranked-play-mark" aria-hidden="true">1<span>VS</span>1</span>
        </div>
        <ChessPoolPicker value={pool} onChange={onPoolChange} prefix="ranked" />
      </section>

      <dl className="ranked-stat-strip" aria-label={`Thống kê ${selectedPool.label}`}>
        <div><dt><Trophy size={22} aria-hidden="true" /> Số ván đã đấu</dt><dd>{statsReady ? played : '—'}</dd></div>
        <div><dt><ChartNoAxesColumnIncreasing size={22} aria-hidden="true" /> Tỷ lệ thắng</dt><dd>{statsReady && played ? winRate + '%' : '—'}</dd></div>
        <div><dt><TrendingUp size={22} aria-hidden="true" /> Đỉnh Elo</dt><dd>{statsReady ? rating?.peakRating ?? 800 : '—'}</dd></div>
      </dl>

      <div className="ranked-launch">
          <Button className="ranked-queue-button" busy={busy} disabled={guest || !canQueue || loading || error} onClick={onQueue}>
            {guest ? <LockKeyhole size={21} aria-hidden="true" /> : <Swords size={21} aria-hidden="true" />}<span>Tìm trận xếp hạng</span><ArrowRight size={19} aria-hidden="true" />
          </Button>
          <span className="ranked-launch-note">{guest ? <Link to="/login"><LogIn size={17} aria-hidden="true" /> Đăng nhập để đấu xếp hạng</Link> : inRoom ? 'Rời phòng hiện tại để bắt đầu trận mới.' : !connected ? 'Đang kết nối máy chủ…' : <><span className="ranked-ready-dot" aria-hidden="true" /> Sẵn sàng cho ván đấu tiếp theo</>}</span>
      </div>
    </div>

    <div className="ranked-secondary-links">
      <ChessRankGuide />
      <Link className="ranked-leaderboard-link" to="/leaderboard"><Trophy size={16} aria-hidden="true" /> Bảng xếp hạng <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </div>
  </div>
}
