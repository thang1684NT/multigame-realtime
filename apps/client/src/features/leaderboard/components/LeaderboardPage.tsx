import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import { XIANGQI_VARIANTS, type XiangqiVariant } from '@multigame/contracts/xiangqi'
import type { GameKey } from '@multigame/contracts'
import {
  ArrowRight, Crown, Grid2X2, Layers, Medal, Palette, RefreshCw, Swords, Trophy, UsersRound
} from 'lucide-react'
import { UnoRankBadge, UnoRankGuide } from '../../../games/uno/UnoRank'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../../components/common/Avatar'
import { EmptyState, ErrorState } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { Field, Select } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import type { Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
import { ChessRankGuide } from '../../chess-ranks/ChessRankPanel'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { XiangqiRankBadge, XiangqiRankGuide } from '../../xiangqi/XiangqiRank'

type Rank = {
  id: string
  rating: number
  played: number
  rankedPlayed?: number
  placementPlayed?: number
  pool?: string
  player: Player
}

const GAME_ORDER: GameKey[] = ['CARO', 'CHESS', 'XIANGQI', 'PICTIONARY', 'UNO']
const GAME_ICON = { CARO: Grid2X2, CHESS: Crown, XIANGQI: Swords, PICTIONARY: Palette, UNO: Layers }
const POOL_KEYS = Object.keys(CHESS_POOLS) as ChessPool[]
const VARIANT_KEYS = Object.keys(XIANGQI_VARIANTS) as XiangqiVariant[]
const formatNumber = (value: number) => new Intl.NumberFormat('vi-VN').format(value)

function MiniRank(props: { game: GameKey; rank: Rank; featured?: boolean }) {
  const placement = props.rank.placementPlayed ?? 10
  if (props.game === 'CHESS')
    return <RankBadge rating={props.rank.rating} placementPlayed={placement} compact={!props.featured} featured={props.featured} />
  if (props.game === 'XIANGQI')
    return <XiangqiRankBadge rating={props.rank.rating} placementPlayed={placement} featured={props.featured} />
  if (props.game === 'UNO')
    return <UnoRankBadge rating={props.rank.rating} placementPlayed={placement} compact={!props.featured} />
  return null
}

function PodiumCard(props: {
  game: GameKey
  rank: Rank
  place: number
  isMe: boolean
}) {
  return <article className={`lb-podium-card place-${props.place} ${props.isMe ? 'is-me' : ''}`}>
    <span className="lb-podium-medal" aria-hidden="true">
      {props.place === 1 ? <Crown size={20} /> : <Medal size={18} />}
      <b>{props.place}</b>
    </span>
    <span className="lb-podium-avatar"><Avatar name={props.rank.player.displayName} src={props.rank.player.avatarUrl} /></span>
    <div className="lb-podium-name">
      <strong title={props.rank.player.displayName}>{props.rank.player.displayName}</strong>
      {props.isMe && <span className="lb-you">Bạn</span>}
    </div>
    <MiniRank game={props.game} rank={props.rank} featured />
    <div className="lb-podium-stats">
      <strong>{formatNumber(props.rank.rating)} <small>Elo</small></strong>
      <span>{formatNumber(props.rank.rankedPlayed ?? props.rank.played)} trận Ranked</span>
    </div>
  </article>
}

function RankRow(props: { game: GameKey; rank: Rank; place: number; isMe: boolean }) {
  return <li className={`lb-row ${props.isMe ? 'is-me' : ''}`}>
    <span className="lb-row-index">{String(props.place).padStart(2, '0')}</span>
    <div className="lb-row-player">
      <span className="lb-row-avatar"><Avatar name={props.rank.player.displayName} src={props.rank.player.avatarUrl} small /></span>
      <div className="lb-row-copy">
        <span className="lb-row-name">
          <strong title={props.rank.player.displayName}>{props.rank.player.displayName}</strong>
          {props.isMe && <span className="lb-you">Bạn</span>}
        </span>
        <span className="lb-row-meta">
          <MiniRank game={props.game} rank={props.rank} />
        </span>
      </div>
    </div>
    <span className="lb-row-games">{formatNumber(props.rank.rankedPlayed ?? props.rank.played)} trận</span>
    <strong className="lb-row-elo">{formatNumber(props.rank.rating)}<small>Elo</small>
      <span className="lb-row-elo-games">{formatNumber(props.rank.rankedPlayed ?? props.rank.played)} trận</span>
    </strong>
  </li>
}

export default function LeaderboardPage() {
  const account = useAppStore(state => state.account)
  const [params, setParams] = useSearchParams()
  const requestedGame = params.get('game') as GameKey | null
  const game: GameKey = requestedGame && GAME_ORDER.includes(requestedGame) ? requestedGame : 'CHESS'
  const pool: ChessPool = POOL_KEYS.includes(params.get('pool') as ChessPool) ? params.get('pool') as ChessPool : 'BLITZ'
  const variant: XiangqiVariant = VARIANT_KEYS.includes(params.get('variant') as XiangqiVariant)
    ? params.get('variant') as XiangqiVariant : 'OPEN'
  const season = params.get('season') ?? ''
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    next.delete('kind')
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const seasons = useApiQuery<Array<{ id: string; name: string }>>('seasons', '/seasons')
  const path = useMemo(() => {
    const query = new URLSearchParams({ game })
    if (game === 'CHESS') {
      query.set('pool', pool)
      query.set('kind', 'ALL')
    }
    if (game === 'XIANGQI') query.set('variant', variant)
    if (season && game !== 'XIANGQI') query.set('seasonId', season)
    return `/leaderboards?${query.toString()}`
  }, [game, pool, variant, season])
  const ranks = useApiQuery<Rank[]>(['leaderboard', game, pool, variant, season], path)

  const rows = ranks.data ?? []
  const podium = [rows[1], rows[0], rows[2]].filter((row): row is Rank => Boolean(row))
  const rest = rows.slice(3)
  const currentId = account?.id
  const isMe = (rank: Rank) => Boolean(currentId && rank.player.id === currentId)
  const seasonName = seasons.data?.find(item => item.id === season)?.name ?? 'Toàn thời gian'
  const formatLabel = game === 'CHESS' ? CHESS_POOLS[pool].label
    : game === 'XIANGQI' ? XIANGQI_VARIANTS[variant].label
      : 'Xếp hạng chung'
  const playLink = game === 'CHESS' ? `/games/chess?mode=ranked&pool=${pool}`
    : game === 'XIANGQI' ? `/games/xiangqi?mode=ranked&variant=${variant}`
    : game === 'UNO' ? `/games/mot?mode=ranked`
      : `/games/${GAME_META[game].slug}`
  const playLabel = game === 'CHESS' || game === 'XIANGQI' || game === 'UNO' ? 'Tìm trận xếp hạng' : 'Vào phòng chơi'

  return <div className="leaderboard-page">
    <header className="lb-hero">
      <div className="lb-hero-copy">
        <span className="eyebrow">BẢNG VINH DANH</span>
        <h1>Bảng xếp hạng</h1>
        <p>Tìm đối thủ, leo hạng và lưu lại mọi ván Ranked của bạn.</p>
        <div className="lb-hero-actions">
          <Link className="btn primary" to={playLink}>{playLabel}<ArrowRight size={17} /></Link>
          <Button variant="secondary" busy={ranks.isFetching} onClick={() => void ranks.refetch()}>
            <RefreshCw size={16} />Làm mới
          </Button>
        </div>
      </div>
      <dl className="lb-hero-stats">
        <div><dt>Kỳ thủ</dt><dd>{ranks.isPending ? '—' : formatNumber(rows.length)}</dd></div>
        <div><dt>Thể thức</dt><dd>{formatLabel}</dd></div>
        <div><dt>Mùa giải</dt><dd>{game === 'XIANGQI' ? 'Theo biến thể' : seasonName}</dd></div>
      </dl>
    </header>

    <section className="lb-controls" aria-label="Bộ lọc bảng xếp hạng">
      <div className="lb-games" role="group" aria-label="Chọn game">
        {GAME_ORDER.map(key => {
          const Icon = GAME_ICON[key]
          return <button key={key} type="button" aria-pressed={game === key}
            className={game === key ? 'active' : ''} onClick={() => update({ game: key })}>
            <span className="lb-game-icon"><Icon size={18} /></span>
            <span>{GAME_META[key].name}</span>
          </button>
        })}
      </div>
      <div className="lb-filters">
        {game === 'CHESS' && <div className="lb-pills" role="group" aria-label="Thể thức cờ vua">
          {POOL_KEYS.map(key => <button key={key} type="button" aria-pressed={pool === key}
            className={pool === key ? 'active' : ''} onClick={() => update({ pool: key })}>
            <strong>{CHESS_POOLS[key].label}</strong><small>{CHESS_POOLS[key].clock}</small>
          </button>)}
        </div>}
        {game === 'XIANGQI' && <div className="lb-pills" role="group" aria-label="Biến thể cờ tướng">
          {VARIANT_KEYS.map(key => <button key={key} type="button" aria-pressed={variant === key}
            className={variant === key ? 'active' : ''} onClick={() => update({ variant: key })}>
            <strong>{XIANGQI_VARIANTS[key].label}</strong>
          </button>)}
        </div>}
        {game !== 'XIANGQI' && <div className="lb-season">
          <Field id="rank-season" label="Mùa giải">
            <Select id="rank-season" value={season} onChange={event => update({ season: event.target.value || null })}>
              <option value="">Toàn thời gian</option>
              {seasons.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </Field>
        </div>}
      </div>
    </section>

    <section className="lb-board" aria-label={`Bảng xếp hạng ${GAME_META[game].name}`} aria-busy={ranks.isFetching}>
      <header className="lb-board-head">
        <div>
          <h2>Bảng vàng {GAME_META[game].name}</h2>
          <p>{game === 'CHESS' ? `${CHESS_POOLS[pool].label} · ${CHESS_POOLS[pool].clock} · 10 trận phân hạng`
            : game === 'XIANGQI' ? `${XIANGQI_VARIANTS[variant].label} · 20+0 · 10 trận phân hạng`
              : 'Tối thiểu 3 trận Ranked để góp mặt'}</p>
        </div>
        {rows.length > 0 && <span className="lb-board-count"><UsersRound size={15} />{formatNumber(rows.length)} kỳ thủ</span>}
      </header>

      {ranks.isPending ? <div className="lb-skeleton" aria-label="Đang tải bảng xếp hạng" role="status">
        {Array.from({ length: 6 }, (_, index) => <span key={index} className="lb-skeleton-row" />)}
      </div> : ranks.isError ? <ErrorState message={ranks.error.message} retry={() => void ranks.refetch()} /> : !rows.length
        ? <div className="lb-empty">
            <EmptyState title="Bảng vàng đang chờ kỳ thủ đầu tiên"
              description={game === 'CHESS' || game === 'XIANGQI'
                ? `Hoàn thành 10 trận phân hạng ${formatLabel} để xuất hiện tại đây.`
                : 'Hoàn thành 3 trận Ranked để xuất hiện tại đây.'} />
            <Link className="btn primary" to={playLink}>{playLabel}<ArrowRight size={17} /></Link>
          </div>
        : <>
            {podium.length > 0 && <div className="lb-podium" aria-label="Ba vị trí dẫn đầu">
              {podium.map(rank => <PodiumCard key={rank.id} game={game} rank={rank} place={rows.indexOf(rank) + 1} isMe={isMe(rank)} />)}
            </div>}
            {rest.length > 0 && <ol className="lb-rows">
              <li className="lb-row-head" aria-hidden="true">
                <span>Hạng</span><span>Kỳ thủ</span><span>Trận</span><span>Elo</span>
              </li>
              {rest.map((rank, index) => <RankRow key={rank.id} game={game} rank={rank} place={index + 4} isMe={isMe(rank)} />)}
            </ol>}
          </>}

      <footer className="lb-board-note">
        <Trophy size={16} />
        <span>{game === 'CHESS' ? 'Mỗi thể thức có bảng Elo riêng, xếp lại sau mỗi ván Ranked được ghi nhận.'
          : game === 'XIANGQI' ? 'Cờ ngửa và cờ úp có bảng Elo riêng, xếp lại sau mỗi ván Ranked được ghi nhận.'
            : 'Xếp hạng theo game, không tính khách và phòng luyện tập.'}</span>
      </footer>
    </section>

    {game === 'CHESS' && <ChessRankGuide />}
    {game === 'XIANGQI' && <XiangqiRankGuide />}
    {game === 'UNO' && <UnoRankGuide rating={rows.find((row) => isMe(row))?.rating} />}
  </div>
}
