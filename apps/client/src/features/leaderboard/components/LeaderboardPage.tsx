import type { GameKey } from '@multigame/contracts'
import { Medal, Trophy } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '../../../components/common/Avatar'
import { PageHeading } from '../../../components/common/PageHeading'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Field, Select } from '../../../components/ui/Field'
import { GAME_META } from '../../../constants/games'
import { useApiQuery } from '../../../hooks/useApiQuery'
import type { Player } from '../../../services/api'
import { type ChessPool } from '@multigame/contracts/chess'
import { ChessPoolPicker, ChessRankGuide } from '../../chess-ranks/ChessRankPanel'
import { RankBadge } from '../../chess-ranks/RankBadge'
import { XiangqiRankBadge, XiangqiRankGuide, XiangqiVariantPicker } from '../../xiangqi/XiangqiRank'
import type { XiangqiVariant } from '@multigame/contracts/xiangqi'
type Rank = { id: string; rating: number; played: number; rankedPlayed?: number; isBot?: boolean; player: Player }
export default function LeaderboardPage() {
  const [game, setGame] = useState<GameKey>('CHESS'),
    [season, setSeason] = useState(''),
    [pool, setPool] = useState<ChessPool>('BLITZ'),
     [kind, setKind] = useState('HUMAN')
  const [variant, setVariant] = useState<XiangqiVariant>('OPEN')
  const seasons = useApiQuery<Array<{ id: string; name: string }>>('seasons', '/seasons'),
    ranks = useApiQuery<Rank[]>(
      'leaderboard',
      `/leaderboards?game=${game}${game === 'CHESS' ? `&pool=${pool}&kind=${kind}` : game === 'XIANGQI' ? `&variant=${variant}` : ''}${season && game !== 'XIANGQI' ? '&seasonId=' + season : ''}`
    )
  return (
    <>
      <PageHeading
        eyebrow="MỖI NƯỚC ĐI ĐỀU CÓ GIÁ TRỊ"
        title="Bảng xếp hạng"
        description="Tìm đối thủ. Chinh phục vị trí tiếp theo."
      />
      <section className="surface leaderboard">
        <div className="filter-toolbar">
          <div className="segmented-tabs">
            {Object.entries(GAME_META).map(([key, meta]) => (
              <button
                className={game === key ? 'active' : ''}
                key={key}
                onClick={() => setGame(key as GameKey)}
              >
                {meta.name}
              </button>
            ))}
          </div>
          {game !== 'XIANGQI' && <Field id="rank-season" label="Mùa giải">
            <Select
              id="rank-season"
              value={season}
              onChange={(event) => setSeason(event.target.value)}
            >
              <option value="">Toàn thời gian</option>
              {seasons.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>}
        </div>
        {game === 'CHESS' && <>
          <ChessPoolPicker value={pool} onChange={setPool} id="leaderboard-pool" />
          <Field id="rank-kind" label="Đối tượng xếp hạng"><Select id="rank-kind" value={kind} onChange={event => setKind(event.target.value)}>
            <option value="HUMAN">Người chơi</option><option value="BOT">Bot</option><option value="ALL">Tất cả</option>
          </Select></Field>
        </>}
        {game === 'XIANGQI' && <XiangqiVariantPicker value={variant} onChange={setVariant} id="leaderboard-xq-variant" />}
        {ranks.isLoading ? (
          <Loading />
        ) : ranks.error ? (
          <ErrorState message={ranks.error.message} retry={() => void ranks.refetch()} />
        ) : !ranks.data?.length ? (
          <EmptyState
            title="Vị trí đầu bảng đang chờ bạn"
            description={['CHESS', 'XIANGQI'].includes(game) ? 'Hoàn thành 10 trận phân hạng trong thể thức này để xuất hiện tại đây.' : 'Hoàn thành ít nhất 3 trận Ranked để xuất hiện tại đây.'}
          />
        ) : (
          <ol className="ranking-list">
            {ranks.data.map((rank, index) => (
              <li key={rank.id} className={index < 3 ? 'top-rank' : ''}>
                <span className="rank-number">
                  {index < 3 ? <Medal size={26} /> : String(index + 1).padStart(2, '0')}
                </span>
                <Avatar name={rank.player.displayName} src={rank.player.avatarUrl} />
                <div className="person-name">
                  <strong>{rank.player.displayName}{rank.isBot && ' · BOT'}</strong>
                  <small>{rank.rankedPlayed ?? rank.played} trận Ranked</small>
                   {game === 'CHESS' && <RankBadge rating={rank.rating} compact />}
                   {game === 'XIANGQI' && <XiangqiRankBadge rating={rank.rating} />}
                </div>
                <strong className="elo">
                  {rank.rating}
                  <small>Elo</small>
                </strong>
              </li>
            ))}
          </ol>
        )}
        <p className="rank-note">
          <Trophy size={16} />
          {game === 'CHESS' ? 'Elo riêng từng thể thức · 10 trận phân hạng · Bot có nhãn và bộ lọc riêng' : game === 'XIANGQI' ? 'Elo riêng từng biến thể · 10 trận phân hạng · Bảng kỳ thủ người thật' : 'Rating riêng từng game · Tối thiểu 3 trận Ranked · Không tính bot và khách'}
        </p>
      </section>
      {game === 'CHESS' && <ChessRankGuide />}
      {game === 'XIANGQI' && <XiangqiRankGuide />}
    </>
  )
}
