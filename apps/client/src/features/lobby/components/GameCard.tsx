import type { GameKey } from '@multigame/contracts'
import { ArrowRight, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { GAME_META } from '../../../constants/games'
export function GameCard({ game }: { game: GameKey }) {
  const meta = GAME_META[game]
  const artExtension = game === 'UNO' ? 'jpg' : game === 'XIANGQI' ? 'webp' : 'png'
  const artwork = (theme: string) => `/artwork/${meta.art}-${theme}.${artExtension}`
  return (
    <Link
      className={`game-card ${meta.art}`}
      to={`/games/${meta.slug}`}
      aria-label={`Chơi ${meta.name}`}
    >
      <div className="game-art" aria-hidden="true">
        {game !== 'MEONO' && <>
          <img className="art-dark" src={artwork('dark')} alt="" />
          <img className="art-light" src={artwork('light')} alt="" />
        </>}
      </div>
      <div className="game-card-content">
        <h2 className={game === 'MEONO' ? 'sr-only' : undefined}>{meta.name}</h2>
        <p className="game-people"><UsersRound size={17} />{meta.people}</p>
        <span className="play-button" aria-hidden="true"><span>Chơi ngay</span><ArrowRight size={23} /></span>
      </div>
    </Link>
  )
}
