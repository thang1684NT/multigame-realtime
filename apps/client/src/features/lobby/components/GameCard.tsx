import type { GameKey } from '@multigame/contracts'
import { ArrowRight, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { GAME_META } from '../../../constants/games'
export function GameCard({ game, featured = false }: { game: GameKey; featured?: boolean }) {
  const meta = GAME_META[game]
  return (
    <Link
      className={`game-card ${meta.art} ${featured ? 'featured' : ''}`}
      to={`/games/${meta.slug}`}
      aria-label={`Chơi ${meta.name}`}
    >
      <div className="game-art" aria-hidden="true">
        <img className="art-dark" src={`/artwork/${meta.art}-dark.png`} alt="" />
        <img className="art-light" src={`/artwork/${meta.art}-light.png`} alt="" />
      </div>
      <div className="game-card-content">
        {featured && (
          <span className="eyebrow game-eyebrow">
            {meta.eyebrow}
            <i />
          </span>
        )}
        <h2>{meta.name}</h2>
        <p className="game-people">
          <UsersRound size={17} />
          {meta.people}
        </p>
        <span className={featured ? 'play-button' : 'round-play'} aria-hidden="true">
          {featured && <span>Chơi ngay</span>}
          <ArrowRight size={23} />
        </span>
      </div>
    </Link>
  )
}
