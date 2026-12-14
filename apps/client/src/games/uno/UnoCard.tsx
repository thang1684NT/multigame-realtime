import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import type { UnoCard } from '@multigame/contracts/uno'
import type { UnoSkinConfig } from './skin'
import { unoCardLabel, unoFacePath } from './skin'

/** A single rendered UNO face (the 54 shared PNG faces). */
export const UnoCardImage = memo(function UnoCardImage({ skin, card, className, decorative = false, loading = 'lazy' }: {
  skin: UnoSkinConfig
  card: UnoCard
  className?: string
  decorative?: boolean
  loading?: 'lazy' | 'eager'
}) {
  return (
    <img
      className={className}
      src={unoFacePath(skin, card)}
      alt={decorative ? '' : unoCardLabel(card)}
      aria-hidden={decorative || undefined}
      draggable={false}
      loading={loading}
    />
  )
})

export type HandFanGeometry = {
  rotate: number
  lift: number
  step: number
  width: number
}

/** Fit a normal fan to the dock. The scrollable strip reserves at least
 *  32px per target when a large hand would bury the corner ranks. */
export function handFanGeometry(total: number, containerWidth = 820): HandFanGeometry {
  const safe = Math.max(total, 1)
  const available = Math.max(160, containerWidth - 32)
  const width = Math.max(44, Math.min(56, Math.round(available / 6)))
  const step = safe > 1
    ? Math.max(6, Math.min(width * 0.72, (available - width) / (safe - 1)))
    : 0
  // Keep fan rotation tiny: every degree of rotation resamples the face and
  // visibly softens the printed number at hand sizes. The arc mainly comes
  // from lift, which the card rounds to whole pixels.
  const spread = Math.min(0.8, 10 / safe)
  return { step, width, rotate: spread, lift: Math.min(1.6, 12 / safe) }
}

export const UnoHandCard = memo(function UnoHandCard({ skin, card, index, total, geometry, playable, isDrawn, faceDown = false, onPlay, onInvalid }: {
  skin: UnoSkinConfig
  card: UnoCard
  index: number
  total: number
  geometry: HandFanGeometry
  playable: boolean
  isDrawn: boolean
  /** Countdown deal-in: face-down backs fly into the fan, then flip face-up. */
  faceDown?: boolean
  onPlay: (card: UnoCard) => void
  onInvalid: (card: UnoCard) => void
}) {
  const middle = (total - 1) / 2
  const rotate = (index - middle) * geometry.rotate
  // Whole-pixel lift: fractional translates resample the face and blur it.
  const lift = Math.round(Math.abs(index - middle) * geometry.lift)
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (isDrawn) button.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [isDrawn])
  return (
    <button
      ref={button}
      type="button"
      className={`uno-card uno-hand-card ${playable ? 'is-playable' : 'is-blocked'} ${isDrawn ? 'is-drawn' : ''} ${faceDown ? 'is-dealing' : ''}`}
      style={{
        '--uno-rot': `${rotate}deg`,
        '--uno-lift': `${lift}px`,
        '--uno-step': index === 0 ? '0px' : `calc(max(var(--space-8), ${Math.floor(geometry.step)}px) - var(--uno-display-w))`,
        '--uno-card-w': `${geometry.width}px`,
        animationDelay: faceDown ? `${index * 180}ms` : undefined,
        zIndex: index + 1
      } as React.CSSProperties}
      disabled={faceDown}
      draggable={playable && !faceDown}
      title={faceDown ? undefined : unoCardLabel(card)}
      aria-label={faceDown ? 'Đang chia bài' : `${unoCardLabel(card)}${playable ? '' : ' — không hợp với lượt này'}`}
      aria-disabled={!playable || faceDown}
      onClick={() => (playable ? onPlay(card) : onInvalid(card))}
      onDragStart={(event) => {
        if (!playable) {
          event.preventDefault()
          return
        }
        event.dataTransfer.setData('text/uno-card', card.id)
        event.dataTransfer.effectAllowed = 'move'
      }}
    >
      {faceDown ? (
        <img key="back" className="uno-hand-card-back" src={skin.cardBack} alt="" aria-hidden="true" draggable={false} />
      ) : (
        <UnoCardImage key="face" skin={skin} card={card} decorative loading="eager" className="uno-hand-card-face is-flip-in" />
      )}
      {isDrawn && <span className="uno-hand-card-drawn" aria-hidden="true">Vừa rút</span>}
    </button>
  )
})

/** Stacked card backs used by pile/hand counts. */
export const UnoBackStack = memo(function UnoBackStack({ skin, count, size = 'md', className }: { skin: UnoSkinConfig; count: number; size?: 'sm' | 'md'; className?: string }) {
  const shown = Math.min(count, 4)
  /* The rotation offsets only depend on the index; computing them once avoids
     rebuilding the array on every timer tick. */
  const layers = useMemo(() => Array.from({ length: shown }, (_, index) => ({
    key: index,
    transform: `translate(${index * 3}px, ${index * -2}px) rotate(${index * 1.4}deg)`
  })), [shown])
  return (
    <span className={`uno-back-stack ${size === 'sm' ? 'is-small' : ''} ${className ?? ''}`} aria-hidden="true">
      {layers.map(layer => (
        <img key={layer.key} src={skin.cardBack} alt="" draggable={false} style={{ transform: layer.transform }} />
      ))}
    </span>
  )
})
