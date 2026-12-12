import { XIANGQI_CLOCKS, type XiangqiClockPreset } from '@multigame/contracts/xiangqi'
import { Hourglass, Timer, Zap } from 'lucide-react'

const details = {
  BLITZ: { icon: Zap, tagline: 'Chớp nhoáng' },
  RAPID: { icon: Timer, tagline: 'Cân bằng' },
  LONG: { icon: Hourglass, tagline: 'Tính sâu' }
}

export function XiangqiClockPicker({ value, onChange }: {
  value: XiangqiClockPreset | 'CUSTOM'
  onChange: (value: XiangqiClockPreset) => void
}) {
  return <fieldset className="xq-clock-options">
    <legend className="sr-only">Thể thức cờ tướng</legend>
    {(Object.keys(XIANGQI_CLOCKS) as XiangqiClockPreset[]).map(key => {
      const preset = XIANGQI_CLOCKS[key], detail = details[key], Icon = detail.icon
      return <label key={key} className={`xq-clock-option ${value === key ? 'selected' : ''}`}>
        <input type="radio" name="casual-xiangqi-clock" value={key} checked={value === key} onChange={() => onChange(key)} aria-label={`${preset.label} ${preset.clock}`} />
        <Icon className="xq-clock-art" strokeWidth={1.5} aria-hidden="true" />
        <strong>{preset.clock}</strong><span>{preset.label}</span><small>{detail.tagline}</small>
      </label>
    })}
  </fieldset>
}
