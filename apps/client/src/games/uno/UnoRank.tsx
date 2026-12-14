import { UNO_RANKS, unoRank } from '@multigame/contracts/uno'
import './uno.css'

const MOT_RANK_ICONS = [
  '/ranks/mot/icon/01-tan-thu.png',
  '/ranks/mot/icon/02-tap-su.png',
  '/ranks/mot/icon/03-thien-xa.png',
  '/ranks/mot/icon/04-cao-thu.png',
  '/ranks/mot/icon/05-tinh-anh.png',
  '/ranks/mot/icon/06-bac-thay.png',
  '/ranks/mot/icon/07-dai-cao-thu.png',
  '/ranks/mot/icon/08-vo-song.png'
] as const

/** Supplied MỘT! rank medallion (transparent PNG, pre-scaled to 256px). */
export function UnoRankIcon(props: { rating: number; className?: string }) {
  const rank = unoRank(props.rating)
  const index = UNO_RANKS.findIndex(item => item.key === rank.key)
  return (
    <img
      className={`uno-rank-icon ${props.className ?? ''}`}
      src={MOT_RANK_ICONS[index] ?? MOT_RANK_ICONS[0]}
      alt=""
      aria-hidden="true"
      draggable={false}
      loading="lazy"
    />
  )
}

export function UnoRankBadge(props: { rating: number; placementPlayed?: number; compact?: boolean }) {
  const rank = unoRank(props.rating)
  return (
    <span className={`uno-rank-badge uno-rank-${rank.key}`} title={`${rank.label} · ${rank.name} · ${props.rating} điểm`}>
      <UnoRankIcon rating={props.rating} />
      <span>{rank.label}</span>
      {!props.compact && <small>{props.rating} điểm</small>}
    </span>
  )
}

export function UnoRankGuide(props: { rating?: number }) {
  const rating = props.rating ?? 400
  const currentKey = unoRank(rating).key
  return (
    <section className="uno-rank-guide" aria-labelledby="uno-rank-guide-title">
      <h3 id="uno-rank-guide-title">Bậc xếp hạng MỘT!</h3>
      <ol>
        {UNO_RANKS.map((rank) => (
          <li key={rank.key} className={rank.key === currentKey ? 'is-current' : ''} aria-current={rank.key === currentKey ? 'true' : undefined}>
            {rank.key === currentKey && <span className="uno-rank-guide-you">Bạn</span>}
            <UnoRankIcon rating={rank.min} />
            <strong>{rank.label}</strong>
            <span className="uno-rank-guide-en">{rank.name} · {rank.max === null ? `${rank.min}+ điểm` : `${rank.min}–${rank.max} điểm`}</span>
          </li>
        ))}
      </ol>
      <p>Điểm khởi tạo 400 (Tân Thủ). Trận xếp hạng 4 người — thứ hạng cuối ván quyết định điểm lên/xuống; 10 trận xếp hạng đầu tính K=64, sau đó K=32, điểm không xuống dưới 0.</p>
    </section>
  )
}
