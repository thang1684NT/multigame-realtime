import type { CSSProperties } from 'react'

/** Each tile shows its portion of one continuous board engraving, below the pieces. */
export function BoardTexture({ index }: { index: number }) {
  return <span className="board-cell-texture" aria-hidden="true" style={{
    '--texture-x': `${(index % 8) / 7 * 100}%`,
    '--texture-y': `${Math.floor(index / 8) / 7 * 100}%`
  } as CSSProperties} />
}
