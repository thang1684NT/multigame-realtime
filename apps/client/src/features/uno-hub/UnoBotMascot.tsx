import { useId } from 'react'

export function UnoBotMascot({ card }: { card: string }) {
  const id = useId()
  const shell = `url(#${id}-shell)`
  return <svg className="mot-bot" viewBox="0 0 280 188" aria-hidden="true" focusable="false" fill="none">
    <defs>
      <linearGradient id={`${id}-shell`} x2=".4" y2="1">
        <stop stopColor="var(--uno-felt-highlight)" />
        <stop offset=".55" stopColor="var(--uno-yellow)" />
        <stop offset="1" stopColor="var(--uno-red)" />
      </linearGradient>
      <radialGradient id={`${id}-glow`}>
        <stop stopColor="var(--uno-blue)" stopOpacity=".32" />
        <stop offset="1" stopColor="var(--uno-blue)" stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="140" cy="96" rx="138" ry="92" fill={`url(#${id}-glow)`} />
    <ellipse cx="140" cy="169" rx="61" ry="8" fill="var(--uno-blue)" opacity=".18" />
    <g className="mot-bot-body" strokeLinecap="round">
      <path d="M114 114Q88 142 65 112M166 114Q196 140 218 101" stroke="var(--uno-yellow)" strokeWidth="13" />
      <rect x="105" y="93" width="70" height="61" rx="27" fill={shell} />
      <ellipse cx="140" cy="129" rx="19" ry="13" transform="rotate(-25 140 129)" fill="var(--uno-red)" stroke="var(--uno-felt-text)" strokeWidth="2" />
      <path d="M136 126l5-4v14" stroke="var(--uno-felt-text)" strokeWidth="4" />
      <path d="M140 36V19" stroke="var(--uno-yellow)" strokeWidth="5" />
      <circle cx="140" cy="16" r="7" fill="var(--uno-red)" stroke="var(--uno-felt-highlight)" strokeWidth="2" />
      <rect x="76" y="54" width="128" height="31" rx="12" fill="var(--uno-red)" />
      <rect x="84" y="31" width="112" height="78" rx="30" fill={shell} />
      <rect x="92" y="40" width="96" height="58" rx="23" fill="var(--uno-surface-raised)" />
      <g className="mot-bot-eyes" fill="var(--uno-blue)">
        <rect x="111" y="54" width="13" height="20" rx="7" />
        <rect x="156" y="54" width="13" height="20" rx="7" />
        <path d="M116 60v3m45-3v3" stroke="var(--uno-felt-text)" strokeWidth="3" />
      </g>
      <path d="M132 80q8 9 16 0" stroke="var(--uno-on-dark)" strokeWidth="3" />
      <path d="M107 79h8m50 0h8" stroke="var(--uno-live-danger)" strokeWidth="5" opacity=".75" />
      <g transform="translate(62 118) rotate(-12)">
        <image className="mot-bot-fan" href="/skins/uno/default/cards/yellow-2.webp" x="-18" y="-54" width="40" height="59" />
        <image href="/skins/uno/default/cards/green-skip.webp" x="-18" y="-54" width="40" height="59" />
        <image href="/skins/uno/default/cards/red-7.webp" x="-18" y="-54" width="40" height="59" transform="rotate(23)" />
        <rect x="-11" y="-10" width="27" height="18" rx="9" fill={shell} />
      </g>
      <g className="mot-bot-play">
        <image key={card} href={`/skins/uno/default/cards/${card}.webp`} x="200" y="34" width="50" height="74" />
        <rect x="206" y="94" width="26" height="19" rx="9" fill={shell} />
      </g>
    </g>
    <path d="M53 19l3 10 10 3-10 3-3 10-3-10-10-3 10-3zM236 128l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" fill="var(--uno-yellow)" />
  </svg>
}
