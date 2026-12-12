import { CHESS_POOLS, CHESS_RANKS, chessRank, type ChessPool, type ChessRating } from '@multigame/contracts/chess'
import { RankBadge } from './RankBadge'

export function ChessPoolPicker({ value, onChange, id = 'chess-pool' }: {
  value: ChessPool; onChange: (pool: ChessPool) => void; id?: string
}) {
  return <fieldset className="chess-pool-picker"><legend>Thể thức cờ vua</legend>
    {Object.entries(CHESS_POOLS).map(([key, pool]) => <label key={key} className={value === key ? 'selected' : ''}>
      <input type="radio" name={id} value={key} checked={value === key} onChange={() => onChange(key as ChessPool)} />
      <strong>{pool.label}</strong><span>{pool.clock}</span>
    </label>)}
  </fieldset>
}

export function ChessRankProgress({ rating }: { rating?: ChessRating }) {
  const elo = rating?.rating ?? 800, placed = rating?.placementPlayed ?? 0, rank = chessRank(elo)
  const next = CHESS_RANKS[CHESS_RANKS.indexOf(rank) + 1]
  const percent = placed < 10 ? placed * 10 : next ? (elo - rank.min) / (next.min - rank.min) * 100 : 100
  return <div className="chess-rank-progress">
    <div className="rank-progress-heading"><RankBadge rating={elo} placementPlayed={placed} />
      <span><strong>{elo}</strong> Elo{placed < 10 && <small>Điểm tạm thời</small>}</span></div>
    <progress value={percent} max={100} aria-label={placed < 10 ? 'Tiến trình phân hạng' : 'Tiến trình lên hạng'} />
    <p>{placed < 10 ? `Còn ${10 - placed} trận xếp hạng để xác định bậc.` : next ? `Còn ${next.min - elo} Elo lên ${next.label}.` : 'Bạn đã đạt bậc Tinh anh.'}</p>
    <small>Cao nhất: {rating?.peakRating ?? 800} Elo · {rating?.played ?? 0} trận · {rating?.wins ?? 0} thắng</small>
  </div>
}

export function ChessRankGuide() {
  return <details className="chess-rank-guide"><summary>Huy hiệu & bảng mốc Elo</summary>
    <p>Ba thể thức dùng chung 8 bậc; Elo, phân hạng và bảng xếp hạng độc lập.</p>
    <table><caption>8 bậc xếp hạng cờ vua</caption><thead><tr><th scope="col">Huy hiệu / Bậc</th><th scope="col">Elo</th></tr></thead>
      <tbody>{CHESS_RANKS.map(rank => <tr key={rank.key}><th scope="row"><RankBadge rating={rank.min} />
      </th><td>{rank.max === null ? `${rank.min}+` : `${rank.min}–${rank.max}`}</td></tr>)}</tbody>
    </table>
    <p>Người mới: 800 Elo tạm thời · 10 trận phân hạng · K = 64, sau đó K = 32. Hòa cũng có thể thay đổi điểm tùy Elo đối thủ.</p>
    <small>Rank nội bộ của ứng dụng; Master và Grandmaster không xác nhận danh hiệu FIDE.</small>
  </details>
}
