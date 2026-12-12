import { useRef, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'

export type HubMode = 'CASUAL' | 'RANKED' | 'PARTY'

const TABS: Array<{ key: HubMode; label: string }> = [
  { key: 'CASUAL', label: 'Giải trí' },
  { key: 'RANKED', label: 'Xếp hạng' },
  { key: 'PARTY', label: 'Tổ đội' }
]

export function hubModeFrom(value: string | null): HubMode {
  const raw = (value ?? 'casual').toLowerCase()
  return raw === 'ranked' ? 'RANKED' : raw === 'party' ? 'PARTY' : 'CASUAL'
}

export function HubTabs({ onSelect }: { onSelect?: (mode: HubMode) => void }) {
  const [searchParams, setSearchParams] = useSearchParams(),
    mode = hubModeFrom(searchParams.get('mode')),
    tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const select = (next: HubMode) => {
    onSelect?.(next)
    setSearchParams(previous => { const params = new URLSearchParams(previous); if (next === 'CASUAL') params.delete('mode'); else params.set('mode', next.toLowerCase()); return params }, { replace: true })
  }

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? TABS.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    select(TABS[next].key)
    tabRefs.current[next]?.focus()
  }

  return (
    <div className="segmented-tabs hub-mode-tabs" role="tablist" aria-label="Chế độ chơi">
      {TABS.map((tab, index) => (
        <button
          key={tab.key}
          ref={(node) => {
            tabRefs.current[index] = node
          }}
          id={'hub-tab-' + tab.key}
          role="tab"
          type="button"
          aria-selected={mode === tab.key}
          aria-controls="hub-panel"
          tabIndex={mode === tab.key ? 0 : -1}
          className={mode === tab.key ? 'active' : ''}
          onClick={() => select(tab.key)}
          onKeyDown={(event) => move(event, index)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
