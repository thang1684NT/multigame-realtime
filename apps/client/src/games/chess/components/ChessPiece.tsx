import { useId } from 'react'

export const PIECE_NAMES: Record<string, string> = {
  p: 'Tốt',
  n: 'Mã',
  b: 'Tượng',
  r: 'Xe',
  q: 'Hậu',
  k: 'Vua'
}
export function ChessPiece({ piece }: { piece: string }) {
  const id = useId().replace(/:/g, ''),
    kind = piece.toLowerCase(),
    white = piece === piece.toUpperCase()
  if (!PIECE_NAMES[kind]) return null
  return (
    <svg
      viewBox="0 0 64 72"
      className={`chess-piece ${white ? 'ivory' : 'obsidian'}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--piece-highlight)" />
          <stop offset=".52" stopColor="var(--piece-fill)" />
          <stop offset="1" stopColor="var(--piece-shade)" />
        </linearGradient>
      </defs>
      <g
        fill={`url(#${id})`}
        stroke="var(--piece-outline)"
        strokeWidth="1.65"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {kind === 'p' && (
          <>
            <circle cx="32" cy="17" r="9" />
            <path d="M24 28h16l-3 9c-1 6 1 10 7 14H20c6-4 8-8 7-14z" />
          </>
        )}
        {kind === 'r' && (
          <>
            <path d="M18 10h8v8h5v-8h7v8h5v-8h7v19l-6 6 1 17H20l1-17-6-6V10z" />
            <path d="M21 29h23M23 37h19" fill="none" />
          </>
        )}
        {kind === 'b' && (
          <>
            <path d="M32 5c-2 8-14 12-14 23 0 7 6 12 14 12s14-5 14-12C46 17 34 13 32 5z" />
            <path d="m36 16-9 13" fill="none" strokeWidth="3" />
            <path d="M25 39h14l-1 6 7 8H19l7-8z" />
          </>
        )}
        {kind === 'n' && (
          <>
            <path d="m39 7-8 4-7-3 2 13-12 17 8 8 12-11-1 12-12 6h27c-1-7 3-16 0-25-2-7-6-10-9-14z" />
            <path d="m23 31 8-6M33 15c7 6 12 11 11 24" fill="none" />
            <circle cx="31" cy="22" r="1.8" fill="var(--piece-outline)" stroke="none" />
          </>
        )}
        {kind === 'q' && (
          <>
            <path d="m15 17 8 29h18l8-29-12 12-5-16-6 16z" />
            <circle cx="15" cy="15" r="3.5" />
            <circle cx="32" cy="10" r="3.5" />
            <circle cx="49" cy="15" r="3.5" />
            <path d="M22 44h20l2 9H20z" />
          </>
        )}
        {kind === 'k' && (
          <>
            <path d="M29 5h6v7h7v6h-7v9h-6v-9h-7v-6h7z" />
            <path d="M19 28c0-9 10-8 13-2 4-6 13-7 13 2 0 5-6 9-7 15l5 10H21l5-10c-1-6-7-10-7-15z" />
            <path d="M23 40h18" fill="none" />
          </>
        )}
        <path d="M19 51h26l4 7H15zM15 58h34l3 7H12z" />
        <path d="M18 61h28" fill="none" opacity=".45" />
      </g>
    </svg>
  )
}
