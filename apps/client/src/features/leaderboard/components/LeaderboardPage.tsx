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
type Rank = { id: string; rating: number; played: number; rankedPlayed?: number; player: Player }
export default function LeaderboardPage() {
  const [game, setGame] = useState<GameKey>('CHESS'),
    [season, setSeason] = useState('')
  const seasons = useApiQuery<Array<{ id: string; name: string }>>('seasons', '/seasons'),
    ranks = useApiQuery<Rank[]>(
      'leaderboard',
      `/leaderboards?game=${game}${season ? '&seasonId=' + season : ''}`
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
          <Field id="rank-season" label="Mùa giải">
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
          </Field>
        </div>
        {ranks.isLoading ? (
          <Loading />
        ) : ranks.error ? (
          <ErrorState message={ranks.error.message} retry={() => void ranks.refetch()} />
        ) : !ranks.data?.length ? (
          <EmptyState
            title="Vị trí đầu bảng đang chờ bạn"
            description="Hoàn thành ít nhất 3 trận Ranked để xuất hiện tại đây."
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
                  <strong>{rank.player.displayName}</strong>
                  <small>{rank.rankedPlayed ?? rank.played} trận Ranked</small>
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
          Rating riêng từng game · Tối thiểu 3 trận Ranked · Không tính bot và khách
        </p>
      </section>
    </>
  )
}
