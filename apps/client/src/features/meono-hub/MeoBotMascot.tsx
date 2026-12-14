import { useId } from 'react'
import { meoCards } from '@multigame/contracts/meono'
import type { Difficulty } from '../../games/meono/BotOptions'

const botCards = { easy: 'tacocat', medium: 'beard-cat', hard: 'attack' } as const

export function MeoBotMascot({ difficulty }: { difficulty: Difficulty }) {
  const id = useId()
  const shell = `url(#${id})`
  const card = meoCards[botCards[difficulty]][1]
  return <svg className="mn-bot" viewBox="0 0 186 126" fill="none" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id={id} x2=".35" y2="1">
        <stop stopColor="var(--mn-paper)" />
        <stop offset="1" stopColor="var(--mn-gold)" />
      </linearGradient>
    </defs>
    <ellipse cx="90" cy="115" rx="39" ry="5" fill="var(--mn-accent)" opacity=".17" />
    <g className="mn-bot-float">
      <path d="M78 96Q42 117 38 89Q37 78 28 82" stroke="var(--mn-gold)" strokeWidth="8" />
      <rect x="64" y="69" width="50" height="38" rx="17" fill={shell} stroke="var(--mn-cta)" strokeWidth="2" />
      <path d="M88 91Q81 84 80 91Q80 96 88 100Q100 93 96 90Q92 87 88 91" fill="var(--mn-cta)" />
      <path d="M108 88Q124 95 138 77" stroke="var(--mn-gold)" strokeWidth="9" />
      <g className="mn-bot-wave" fill={shell} stroke="var(--mn-cta)" strokeWidth="2">
        <path d="M68 85Q48 91 36 65" stroke="var(--mn-gold)" strokeWidth="10" fill="none" />
        <rect x="22" y="47" width="24" height="25" rx="11" />
        <path d="M29 56v1m5-4v1m5 2v1m-7 6h4" strokeWidth="3.5" />
      </g>
      <path d="M89 32V15" stroke="var(--mn-gold)" strokeWidth="4" />
      <circle cx="89" cy="13" r="5" fill="var(--mn-cta)" stroke="var(--mn-gold)" strokeWidth="2" />
      <path d="M49 48L51 15Q51 9 57 13L79 29H99L121 13Q127 9 127 15L129 48V62Q129 80 110 80H68Q49 80 49 62Z" fill={shell} stroke="var(--mn-cta)" strokeWidth="2" />
      <path d="m57 22 12 9-13 5zm64 0-12 9 13 5z" fill="var(--mn-cta)" />
      <rect x="55" y="35" width="68" height="39" rx="16" fill="var(--mn-ink)" />
      <g className="mn-bot-eyes" fill="var(--mn-gold)">
        <rect x="69" y="44" width="9" height="14" rx="5" /><rect x="100" y="44" width="9" height="14" rx="5" />
      </g>
      <path d="M82 60q3 6 7 0 4 6 7 0" stroke="var(--mn-paper)" strokeWidth="2.5" />
      <path d="M65 61h6m36 0h6" stroke="var(--mn-cta)" strokeWidth="4" />
      <g transform="rotate(14 147 64)">
        <image key={card} href={`/skins/meono/cards/${card}.png`} x="133" y="37" width="29" height="45" />
        <rect x="135" y="73" width="19" height="13" rx="6" fill={shell} stroke="var(--mn-cta)" strokeWidth="2" />
      </g>
    </g>
    <path d="M24 18v12m-6-6h12m120 75h8m-4-4v8" stroke="var(--mn-accent)" strokeWidth="3" />
  </svg>
}
