import { XIANGQI_RANKS, XIANGQI_VARIANTS, xiangqiRank, type XiangqiRating, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import { Field, Select } from '../../components/ui/Field'
import { XiangqiSeal } from '../../games/xiangqi/components/XiangqiUi'

export function XiangqiVariantPicker({ value, onChange, id = 'xiangqi-variant' }: { value: XiangqiVariant; onChange: (value: XiangqiVariant) => void; id?: string }) {
  return <Field id={id} label="Biến thể cờ tướng"><Select id={id} value={value} onChange={event => onChange(event.target.value as XiangqiVariant)}>
    {Object.entries(XIANGQI_VARIANTS).map(([key, variant]) => <option value={key} key={key}>{variant.label}</option>)}
  </Select></Field>
}
export function XiangqiRankBadge({ rating, placementPlayed = 10, featured = false }: { rating: number; placementPlayed?: number; featured?: boolean }) {
  const rank = xiangqiRank(rating), index = XIANGQI_RANKS.findIndex(item => item.key === rank.key)
  return <span className={`xq-rank-badge ${featured ? 'xq-rank-featured' : ''}`} data-rank={placementPlayed < 10 ? 'placement' : rank.key}><XiangqiSeal index={index} placement={placementPlayed < 10} /><span>{featured ? <><strong>{placementPlayed < 10 ? 'Chưa xếp hạng' : rank.label}</strong>{placementPlayed < 10 && <small>Phân hạng {placementPlayed}/10 trận</small>}</> : placementPlayed < 10 ? `Phân hạng ${placementPlayed}/10` : rank.label}</span></span>
}
export function XiangqiRankProgress({ rating }: { rating?: XiangqiRating }) {
  return <div className="xq-rating-summary"><XiangqiRankBadge rating={rating?.rating ?? 800} placementPlayed={rating?.placementPlayed ?? 0} />
    <strong>{rating?.rating ?? 800} <small>Elo</small></strong><span>{rating?.played ?? 0} trận · {rating?.wins ?? 0} thắng</span>
  </div>
}
export function XiangqiRankGuide() {
  return <details className="surface xq-rank-guide"><summary>9 bậc kỳ thủ · Cờ tướng</summary>
    <p>Cờ ngửa và cờ úp có thứ hạng riêng. Hoàn thành 10 trận đầu để nhận hạng.</p>
    <ol className="xq-rank-ladder" aria-label="Các bậc xếp hạng">{XIANGQI_RANKS.map((rank, index) => <li key={rank.key}><XiangqiSeal index={index} /><span><strong>{rank.label}</strong><small>{rank.min}–{rank.max ?? '∞'} Elo</small></span></li>)}</ol>
  </details>
}
