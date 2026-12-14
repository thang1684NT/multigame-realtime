import { useRef, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { hubModeFrom, type HubMode } from '../game-hub/components/HubTabs'

const tabs: Array<{ key: HubMode; label: string }> = [
  { key: 'CASUAL', label: 'Giải trí' },
  { key: 'RANKED', label: 'Xếp hạng' },
  { key: 'PARTY', label: 'Tổ đội' }
]

export function XiangqiHubTabs() {
  const [params, setParams] = useSearchParams()
  const mode = hubModeFrom(params.get('mode'))
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const select = (key: HubMode) => setParams(previous => {
    const next = new URLSearchParams(previous)
    if (key === 'CASUAL') next.delete('mode')
    else next.set('mode', key.toLowerCase())
    return next
  }, { replace: true })
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    select(tabs[next].key)
    refs.current[next]?.focus()
  }
  return <div className="segmented-tabs hub-mode-tabs xq-mode-tabs" role="tablist" aria-label="Chế độ chơi">
    {tabs.map((tab, index) => <button key={tab.key} ref={node => { refs.current[index] = node }} id={'hub-tab-' + tab.key} role="tab" type="button" aria-selected={mode === tab.key} aria-controls="hub-panel" tabIndex={mode === tab.key ? 0 : -1} className={mode === tab.key ? 'active' : ''} onClick={() => select(tab.key)} onKeyDown={event => move(event, index)}>{tab.label}</button>)}
  </div>
}
