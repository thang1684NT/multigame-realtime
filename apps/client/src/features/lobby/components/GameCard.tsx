import type { GameKey } from '@multigame/contracts'
import { ArrowRight, UsersRound } from 'lucide-react'
import { GAME_META } from '../../../constants/games'
import { useLobbyStore } from '../stores/lobby.store'
export function GameCard({ game, featured = false }: { game: GameKey; featured?: boolean }) {
  const meta = GAME_META[game],
    setDialog = useLobbyStore((state) => state.setDialog)
  return (
    <article
      className={`game-card ${meta.art} ${featured ? 'featured' : ''}`}
      aria-label={meta.name}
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
        <button
          type="button"
          className={featured ? 'play-button' : 'round-play'}
          aria-label={`Chơi ${meta.name}`}
          onClick={() => setDialog({ kind: 'play', game })}
        >
          {featured && <span>Chơi ngay</span>}
          <ArrowRight size={23} />
        </button>
      </div>
    </article>
  )
}
