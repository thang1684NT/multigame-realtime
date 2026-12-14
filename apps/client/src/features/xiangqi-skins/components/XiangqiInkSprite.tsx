import { useEffect } from 'react'
import { useReducedMotion } from 'motion/react'
import { mediaUrl } from '../../../utils/media'

const CELL_WIDTH = 100 / 9
const CELL_HEIGHT = 10
const COLUMNS = 8
const ROWS = 8

const keyframesInjected = new Set<number>()

/**
 * One @keyframes rule per frame count: every stop pins the atlas cell for its
 * frame and steps(1) holds it until the next stop. CSS animations are not tied
 * to requestAnimationFrame, which can be throttled in background tabs and
 * previously froze the ink mid-pose so the effect looked missing.
 */
function ensureAtlasKeyframes(frames: number) {
  if (keyframesInjected.has(frames) || typeof document === 'undefined') return
  keyframesInjected.add(frames)
  const stops: string[] = []
  for (let frame = 0; frame < frames; frame += 1) {
    const column = frame % COLUMNS
    const row = Math.floor(frame / COLUMNS)
    stops.push(`${(frame / frames * 100).toFixed(4)}% { background-position: ${(column / (COLUMNS - 1) * 100).toFixed(4)}% ${(row / (ROWS - 1) * 100).toFixed(4)}%; }`)
  }
  const last = frames - 1
  stops.push(`100% { background-position: ${((last % COLUMNS) / (COLUMNS - 1) * 100).toFixed(4)}% ${(Math.floor(last / COLUMNS) / (ROWS - 1) * 100).toFixed(4)}%; }`)
  const style = document.createElement('style')
  style.dataset.xqAtlasKeyframes = String(frames)
  style.textContent = `@keyframes xq-atlas-${frames} { ${stops.join(' ')} }`
  document.head.append(style)
}

/**
 * Frame-by-frame ink sprite (8x8 atlas). Position is expressed in board
 * percentages so the effect follows the responsive board without measuring.
 */
export function XiangqiInkSprite({ src, square, frames = 64, duration = 1000, scale = 1.55, className = '' }: {
  src: string; square: number; frames?: number; duration?: number; scale?: number; className?: string
}) {
  const reduced = useReducedMotion()
  useEffect(() => { if (!reduced) ensureAtlasKeyframes(frames) }, [reduced, frames])
  if (reduced) return null
  const column = square % 9, row = 9 - Math.floor(square / 9)
  const left = (column + 0.5) * CELL_WIDTH, top = (row + 0.5) * CELL_HEIGHT
  return <span className={`xq-ink-sprite ${className}`} aria-hidden="true" style={{
    left: `${left}%`, top: `${top}%`,
    width: `${CELL_WIDTH * scale}%`, height: `${CELL_HEIGHT * scale}%`,
    backgroundImage: `url("${mediaUrl(src)}")`,
    animation: `xq-atlas-${frames} ${duration}ms steps(1) both`
  }} />
}
