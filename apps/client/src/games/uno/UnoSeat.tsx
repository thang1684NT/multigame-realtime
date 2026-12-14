import { memo } from 'react'
import type { PlayerInfo } from '@multigame/contracts'
import type { UnoSeat as UnoSeatState, UnoColor } from '@multigame/contracts/uno'
import { Avatar } from '../../components/common/Avatar'
import { mediaUrl } from '../../utils/media'
import { UnoRankBadge } from './UnoRank'
import { UnoBackStack } from './UnoCard'
import type { UnoSkinConfig } from './skin'

export type SeatSlot =
  | 'top' | 'top-left' | 'top-right'
  | 'left' | 'left-top' | 'left-low'
  | 'right' | 'right-top' | 'right-low'

/** Natural seats around the oval felt, indexed by distance from the local player. */
const SLOTS_BY_OPPONENTS: Record<number, SeatSlot[]> = {
  1: ['top'],
  2: ['top-left', 'top-right'],
  3: ['left', 'top', 'right'],
  4: ['left-low', 'left-top', 'top-right', 'right-low'],
  5: ['left-low', 'left-top', 'top', 'right-top', 'right-low']
}

export function seatsFor(count: number): SeatSlot[] {
  return SLOTS_BY_OPPONENTS[Math.min(5, Math.max(1, count))] ?? SLOTS_BY_OPPONENTS[5]
}

const COLOR_LABEL: Record<UnoColor, string> = {
  RED: 'Đỏ',
  YELLOW: 'Vàng',
  GREEN: 'Xanh lá',
  BLUE: 'Xanh dương'
}

export function colorLabel(color: UnoColor | null | undefined) {
  return color ? COLOR_LABEL[color] : null
}

function SeatRing({ progress }: { progress: number }) {
  const clamped = Math.min(1, Math.max(0, progress))
  return (
    <svg className={`uno-seat-ring ${clamped <= 0.25 ? 'is-danger' : ''}`} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="47" className="uno-seat-ring-track" />
      <circle cx="50" cy="50" r="47" className="uno-seat-ring-value" pathLength={100} strokeDasharray={`${clamped * 100} 100`} />
    </svg>
  )
}

/** Compact opponent pod: avatar, name, rank and face-down card count. */
export const UnoSeatPod = memo(function UnoSeatPod({
  skin,
  seat,
  player,
  slot,
  progress,
  secondsLeft,
  calledUno,
  offline,
  self = false,
  compact = false
}: {
  skin: UnoSkinConfig
  seat: UnoSeatState
  player?: PlayerInfo
  slot?: SeatSlot
  progress?: number
  secondsLeft?: number
  calledUno: boolean
  offline: boolean
  self?: boolean
  compact?: boolean
}) {
  const current = progress !== undefined
  const clamped = Math.min(1, Math.max(0, progress ?? 0))
  const rating = player?.rating
  const danger = clamped <= 0.25
  return (
    <div
      className={`uno-seat ${slot ? `uno-seat-${slot}` : ''} ${current ? 'is-current' : ''} ${self ? 'is-self' : ''} ${offline ? 'is-offline' : ''} ${compact ? 'is-compact' : ''}`}
      style={{ '--uno-seat-progress': clamped } as React.CSSProperties}
      aria-current={current || undefined}
    >
      <div className="uno-seat-avatar">
        <Avatar name={seat.nickname} src={mediaUrl(player?.avatarPath)} />
        {current && <SeatRing progress={clamped} />}
        {calledUno && <img className="uno-seat-uno" src={skin.ui.bubbleMot} alt="Đã hô MỘT!" />}
      </div>
      <div className="uno-seat-copy">
        <strong className="uno-seat-name" title={seat.nickname}>
          {seat.nickname}
          {player?.isBot && <span className="uno-seat-bot">BOT</span>}
        </strong>
        <span className="uno-seat-sub">
          {rating !== undefined
            ? <UnoRankBadge rating={rating} compact />
            : <span className="uno-seat-role">{player?.isBot ? `Bot ${player.difficulty === 'hard' ? 'khó' : player.difficulty === 'easy' ? 'dễ' : 'vừa'}` : self ? 'Bạn' : 'Khách'}</span>}
          {!offline && <i className="uno-seat-online" aria-label="Đang online" />}
        </span>
      </div>
      <span className="uno-seat-count" aria-label={`${seat.cardCount} lá trên tay`}>
        <UnoBackStack skin={skin} count={seat.cardCount} size="sm" className="uno-seat-backs" />
        <b>{seat.cardCount}</b>
      </span>
      {current && secondsLeft !== undefined && (
        <span className={`uno-seat-clock ${danger ? 'is-danger' : ''}`} role="timer" aria-label={`Còn ${secondsLeft} giây`}>
          {secondsLeft}s
        </span>
      )}
      {offline && <span className="uno-seat-offline">Mất kết nối</span>}
    </div>
  )
})

/** The local player, kept in the dock under the table: avatar + name only,
 *  with the countdown ring around the avatar instead of a large glass card. */
export const UnoSelfPod = memo(function UnoSelfPod({
  skin,
  seat,
  player,
  progress,
  secondsLeft,
  calledUno,
  offline
}: {
  skin: UnoSkinConfig
  seat: UnoSeatState
  player?: PlayerInfo
  progress?: number
  secondsLeft?: number
  calledUno: boolean
  offline: boolean
}) {
  const current = progress !== undefined
  const clamped = Math.min(1, Math.max(0, progress ?? 0))
  const danger = clamped <= 0.25
  return (
    <div
      className={`uno-now ${current ? 'is-current' : ''} ${offline ? 'is-offline' : ''}`}
      style={{ '--uno-seat-progress': clamped } as React.CSSProperties}
    >
      <div className="uno-seat-avatar">
        <Avatar name={seat.nickname} src={mediaUrl(player?.avatarPath)} />
        {current && <SeatRing progress={clamped} />}
        {calledUno && <img className="uno-seat-uno" src={skin.ui.bubbleMot} alt="Đã hô MỘT!" />}
      </div>
      <strong className="uno-now-name" title={seat.nickname}>
        {seat.nickname}
        {player?.isBot && <span className="uno-seat-bot">BOT</span>}
      </strong>
      <span className="uno-now-meta">
        <UnoBackStack skin={skin} count={seat.cardCount} size="sm" className="uno-seat-backs" />
        <b>{seat.cardCount}</b>
        <span>lá trên tay</span>
      </span>
      {current && secondsLeft !== undefined && (
        <em className={`uno-now-clock ${danger ? 'is-danger' : ''}`} role="timer" aria-label={`Còn ${secondsLeft} giây`}>
          {secondsLeft}s
        </em>
      )}
    </div>
  )
})
