import { CHESS_POOLS, type ChessPool } from '@multigame/contracts/chess'
import { Hourglass, Timer, Zap } from 'lucide-react'

const poolDetails = {
  BLITZ: { icon: Zap, tagline: 'Chớp nhoáng', description: '3 phút mỗi bên, cộng 2 giây sau mỗi nước đi' },
  RAPID: { icon: Timer, tagline: 'Cân bằng', description: '10 phút mỗi bên, cộng 5 giây sau mỗi nước đi' },
  LONG: { icon: Hourglass, tagline: '60 giây/nước', description: '20 phút mỗi bên, không cộng giờ, tối đa 60 giây mỗi nước' }
}

export function ChessPoolPicker({ value, onChange, prefix }: {
  value: ChessPool | 'CUSTOM'
  onChange: (pool: ChessPool) => void
  prefix: string
}) {
  return <fieldset className="ranked-pool-cards">
    <legend className="sr-only">Thể thức cờ vua</legend>
    {(Object.keys(CHESS_POOLS) as ChessPool[]).map(key => {
      const preset = CHESS_POOLS[key], detail = poolDetails[key], Icon = detail.icon
      const id = `${prefix}-pool-${key}`
      return <label key={key} className={`ranked-pool-card ranked-pool-${key.toLowerCase()} ${value === key ? 'selected' : ''}`}>
        <input className="ranked-pool-input" type="radio" name={`${prefix}-chess-pool`} value={key} checked={value === key} onChange={() => onChange(key)} aria-labelledby={`${id}-name ${id}-clock`} aria-describedby={`${id}-description`} />
        <span className="ranked-pool-art" aria-hidden="true"><span /><Icon strokeWidth={1.5} /></span>
        <strong className="ranked-pool-clock" id={`${id}-clock`}>{preset.clock}</strong>
        <span className="ranked-pool-name" id={`${id}-name`}>{preset.label}</span>
        <span className="ranked-pool-tagline">{detail.tagline}</span>
        <span className="sr-only" id={`${id}-description`}>{detail.description}</span>
      </label>
    })}
  </fieldset>
}
