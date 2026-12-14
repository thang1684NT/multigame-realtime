import type { ReactNode } from 'react'
export function PageHeading({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow?: string
  title: ReactNode
  description?: string
  action?: ReactNode
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action && <div className="page-actions">{action}</div>}
    </header>
  )
}
