import type { ButtonHTMLAttributes, PropsWithChildren, ReactNode } from 'react'

export function XiangqiButton({ variant = 'primary', busy, className = '', children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger'
  busy?: boolean
}) {
  return <button type="button" {...props} className={`xq-button xq-button-${variant} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined}>
    {busy && <span className="spinner" aria-hidden="true" />}{children}
  </button>
}

export function XiangqiPanel({ title, icon, children, className = '' }: PropsWithChildren<{ title?: string; icon?: ReactNode; className?: string }>) {
  return <section className={`xq-panel ${className}`}>{title && <header className="xq-panel-heading">{icon}<h2>{title}</h2></header>}{children}</section>
}

const rankIcons = ['01-tan-thu', '02-tap-su', '03-cao-thu', '04-tinh-anh', '05-kien-tuong', '06-dai-su', '07-dac-cap-dai-su', '08-ky-ton', '09-ky-vuong'] as const

export function XiangqiSeal({ index = 0, placement = false, className = '' }: { index?: number; placement?: boolean; className?: string }) {
  if (placement) return <svg className={`xq-rank-seal ${className}`} viewBox="0 0 128 128" fill="none" aria-hidden="true"><use href="/artwork/xiangqi/rank-seals.svg#placement" /></svg>
  return <img className={`xq-rank-seal ${className}`} src={`/artwork/xiangqi/ranks/${rankIcons[index] ?? rankIcons[0]}.webp`} width="512" height="512" alt="" aria-hidden="true" decoding="async" />
}

export function XiangqiDivider() {
  return <img className="xq-divider" src="/artwork/xiangqi/cloud-divider.svg" alt="" aria-hidden="true" />
}

export function XiangqiIcon({ name, size = 17 }: { name: 'scroll' | 'chat' | 'draw' | 'resign' | 'settings' | 'flip'; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><use href={`/artwork/xiangqi/function-icons.svg#${name}`} /></svg>
}
