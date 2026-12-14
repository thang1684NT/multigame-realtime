import { useId } from 'react'

export function ChessBotMascot() {
  const id = useId()
  return <div className="chess-bot-mascot" aria-hidden="true">
    <svg viewBox="0 0 280 200" fill="none" focusable="false">
      <defs>
        <linearGradient id={`${id}-shell`} x1="100" y1="45" x2="178" y2="151" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--ranked-blue)" /><stop offset="1" stopColor="var(--ranked-purple)" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop stopColor="var(--ranked-purple)" stopOpacity=".2" /><stop offset="1" stopColor="var(--ranked-purple)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="140" cy="103" rx="110" ry="90" fill={`url(#${id}-glow)`} />
      <g stroke="var(--ranked-purple)" strokeWidth="1.5" strokeLinejoin="round">
        <path d="m73 164 76-23 75 24-77 24z" fill="var(--ranked-surface-strong)" />
        <g fill="var(--ranked-purple)" fillOpacity=".25" stroke="none">
          <path d="m92 158 19-6 19 6-19 6zM130 146l19-5 19 6-19 6zM111 164l19-6 19 6-19 6zM149 153l19-6 19 6-19 6zM130 176l19-6 19 6-21 7zM168 164l19-6 19 6-19 6z" />
        </g>
      </g>
      <ellipse className="chess-bot-shadow" cx="143" cy="164" rx="40" ry="7" fill="var(--ranked-purple)" opacity=".2" />
      <g className="chess-bot-float">
        <g className="chess-bot-wave" stroke="var(--ranked-purple)" strokeWidth="2" strokeLinecap="round">
          <path d="M116 119c-13 4-25-3-26-19" stroke={`url(#${id}-shell)`} strokeWidth="12" />
          <rect x="80" y="83" width="19" height="22" rx="8" fill={`url(#${id}-shell)`} />
          <path d="m83 87-3-9m9 7v-11m6 12 4-9" strokeWidth="5" />
        </g>
        <path d="M167 119c17 8 28 1 36-14" stroke={`url(#${id}-shell)`} strokeWidth="12" strokeLinecap="round" />
        <rect x="115" y="137" width="18" height="19" rx="8" fill="var(--ranked-purple)" />
        <rect x="151" y="137" width="18" height="19" rx="8" fill="var(--ranked-purple)" />
        <rect x="111" y="106" width="62" height="42" rx="17" fill={`url(#${id}-shell)`} />
        <path d="M132 119h5v5h9v-5h5v15h-19z" fill="var(--ranked-surface-strong)" />
        <path d="M130 137h23" stroke="var(--ranked-surface-strong)" strokeWidth="3" strokeLinecap="round" />
        <path d="M142 42V25m-6 6h12" stroke="var(--ranked-blue)" strokeWidth="4" strokeLinecap="round" />
        <rect x="88" y="64" width="16" height="25" rx="7" fill="var(--ranked-purple)" />
        <rect x="181" y="64" width="16" height="25" rx="7" fill="var(--ranked-purple)" />
        <rect x="96" y="42" width="93" height="69" rx="25" fill={`url(#${id}-shell)`} />
        <rect x="104" y="51" width="77" height="49" rx="19" fill="var(--ranked-surface-strong)" />
        <g className="chess-bot-eyes" fill="var(--ranked-blue)">
          <rect x="119" y="64" width="12" height="17" rx="6" />
          <rect x="154" y="64" width="12" height="17" rx="6" />
        </g>
        <path d="M136 86q7 6 14 0" stroke="var(--ranked-blue)" strokeWidth="3" strokeLinecap="round" />
        <g fill="var(--ranked-purple)" opacity=".5"><ellipse cx="117" cy="85" rx="5" ry="2.5" /><ellipse cx="169" cy="85" rx="5" ry="2.5" /></g>
        <g className="chess-bot-pawn" fill="var(--ranked-piece-fill)" stroke="var(--ranked-purple)" strokeWidth="1.5" strokeLinejoin="round">
          <circle cx="213" cy="78" r="8" />
          <path d="M208 86h10l-2 8 7 10h-20l7-10zM202 105h22l2 5h-26z" />
        </g>
      </g>
      <g className="chess-bot-sparkles" stroke="var(--ranked-blue)" strokeWidth="2" strokeLinecap="round">
        <path d="M62 64v10m-5-5h10M217 40v8m-4-4h8" />
        <circle cx="60" cy="123" r="3" stroke="var(--ranked-purple)" /><circle cx="230" cy="137" r="2" />
      </g>
    </svg>
  </div>
}
