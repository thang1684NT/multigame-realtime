import { motion, useReducedMotion } from 'motion/react'
import type { CSSProperties } from 'react'

function BlossomBranch({ mirrored = false }: { mirrored?: boolean }) {
  return <svg className={`sakura-check-branch ${mirrored ? 'mirrored' : ''}`} viewBox="0 0 48 64" aria-hidden="true">
    <path className="branch-stem" d="M6 59 Q29 44 23 24 Q19 13 7 9 M24 32 Q40 29 42 15 M20 43 Q8 35 7 28" />
    <g transform="translate(24 25)">{Array.from({ length: 5 }, (_, i) => <path key={i} d="M0 0 C-9 -4 -7 -14 0 -10 C7 -14 9 -4 0 0Z" transform={`rotate(${i * 72})`} />)}<circle r="2" /></g>
    <path className="branch-leaf" d="M11 44 Q-1 44 6 35 Q15 34 11 44 M35 28 Q30 15 41 17 Q45 24 35 28" />
    <circle className="branch-spark" cx="11" cy="17" r="1.2" /><circle className="branch-spark" cx="36" cy="45" r="1.5" />
  </svg>
}

export function SakuraCheckBanner() {
  const reduced = useReducedMotion()
  return <motion.div key="check" className={`skin-check-banner sakura-check-plaque ${reduced ? 'reduced' : ''}`} role="status"
    initial={{ opacity: 0, scaleX: reduced ? 1 : .72, y: reduced ? 0 : -12, filter: reduced ? 'none' : 'blur(6px)' }}
    animate={{ opacity: 1, scaleX: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0 }}
    transition={{ duration: reduced ? .15 : .65, ease: [.16, 1, .3, 1] }}>
    <span className="sakura-check-moon" aria-hidden="true" />
    <span className="sakura-check-corners" aria-hidden="true"><i /><i /><i /><i /></span>
    <BlossomBranch />
    <div className="sakura-check-copy"><small>NGUYỆT ẤN CẢNH BÁO</small><strong>CHIẾU TƯỚNG!</strong><span className="sakura-check-underline" aria-hidden="true"><i />◆<i /></span></div>
    <BlossomBranch mirrored />
    {!reduced && <span className="sakura-check-entry-petals" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--entry-petal': i } as CSSProperties} />)}</span>}
  </motion.div>
}
