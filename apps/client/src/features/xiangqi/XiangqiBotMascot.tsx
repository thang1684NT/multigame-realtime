import { useId } from 'react'

export function XiangqiBotMascot() {
  const id = useId()
  return <div className="xq-bot-mascot" aria-hidden="true">
    <svg viewBox="0 0 280 200" fill="none" focusable="false">
      <defs>
        <linearGradient id={`${id}-shell`} x1="100" y1="45" x2="178" y2="151" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--xq-ivory)" /><stop offset="1" stopColor="var(--xq-brass)" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}><stop stopColor="var(--xq-brass)" stopOpacity=".2" /><stop offset="1" stopColor="var(--xq-brass)" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="140" cy="103" rx="110" ry="90" fill={`url(#${id}-glow)`} />
      <g stroke="var(--xq-brass)" strokeWidth="1.5" strokeLinejoin="round">
        <path d="m73 164 76-23 75 24-77 24z" fill="var(--xq-surface-soft)" />
        <g opacity=".5"><path d="m88 164 61-18 60 19-62 19zM103 159l60 20m-45-25 60 20m-44-25 59 20M102 169l60-18m-45 23 60-18m-45 23 60-18" /></g>
      </g>
      <ellipse cx="143" cy="164" rx="40" ry="7" fill="var(--xq-brass)" opacity=".15" />
      <g className="xq-bot-float">
        <g className="xq-bot-wave" stroke="var(--xq-brass)" strokeWidth="2" strokeLinecap="round">
          <path d="M116 119c-13 4-25-3-26-19" stroke={`url(#${id}-shell)`} strokeWidth="12" />
          <rect x="80" y="83" width="19" height="22" rx="8" fill={`url(#${id}-shell)`} />
          <path d="m83 87-3-9m9 7v-11m6 12 4-9" strokeWidth="5" />
        </g>
        <path d="M167 119c17 8 28 1 36-14" stroke={`url(#${id}-shell)`} strokeWidth="12" strokeLinecap="round" />
        <rect x="115" y="137" width="18" height="19" rx="8" fill="var(--xq-brass)" /><rect x="151" y="137" width="18" height="19" rx="8" fill="var(--xq-brass)" />
        <rect x="111" y="106" width="62" height="42" rx="17" fill={`url(#${id}-shell)`} />
        <circle cx="142" cy="126" r="12" fill="var(--xq-cinnabar)" /><text x="142" y="132" fill="var(--xq-ivory)" fontSize="17" fontWeight="700" textAnchor="middle">帥</text>
        <path d="M142 42V30" stroke="var(--xq-brass)" strokeWidth="4" /><circle cx="142" cy="26" r="5" fill="var(--xq-cinnabar)" />
        <rect x="88" y="64" width="16" height="25" rx="7" fill="var(--xq-brass)" /><rect x="181" y="64" width="16" height="25" rx="7" fill="var(--xq-brass)" />
        <rect x="96" y="42" width="93" height="69" rx="25" fill={`url(#${id}-shell)`} />
        <rect x="104" y="51" width="77" height="49" rx="19" fill="var(--xq-surface-soft)" />
        <g className="xq-bot-eyes" fill="var(--xq-brass)"><rect x="119" y="64" width="12" height="17" rx="6" /><rect x="154" y="64" width="12" height="17" rx="6" /></g>
        <path d="M136 86q7 6 14 0" stroke="var(--xq-brass)" strokeWidth="3" strokeLinecap="round" />
        <g fill="var(--xq-cinnabar)" opacity=".6"><ellipse cx="117" cy="85" rx="5" ry="2.5" /><ellipse cx="169" cy="85" rx="5" ry="2.5" /></g>
        <circle cx="213" cy="94" r="19" fill="var(--xq-ivory)" stroke="var(--xq-brass)" strokeWidth="2" /><circle cx="213" cy="94" r="15" stroke="var(--xq-red)" strokeOpacity=".45" />
        <text x="213" y="101" fill="var(--xq-red)" fontSize="23" fontWeight="700" textAnchor="middle">馬</text>
      </g>
      <g className="xq-bot-sparkles" stroke="var(--xq-brass)" strokeWidth="2" strokeLinecap="round"><path d="M62 64v10m-5-5h10M217 40v8m-4-4h8" /><circle cx="60" cy="123" r="3" /><circle cx="230" cy="137" r="2" /></g>
    </svg>
  </div>
}
