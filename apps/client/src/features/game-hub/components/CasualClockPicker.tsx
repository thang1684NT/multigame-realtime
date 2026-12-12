import { CASUAL_CLOCKS, type CasualClockChoice, type CasualClockPreset } from '@multigame/contracts/clocks'
import { Hourglass, SlidersHorizontal, Timer, Zap } from 'lucide-react'

const icons = { BULLET: Zap, BLITZ: Zap, RAPID: Timer, STANDARD: Hourglass, CUSTOM: SlidersHorizontal }

export function CasualClockPicker({ value, onChange, game }: {
  value: CasualClockChoice
  onChange: (value: CasualClockChoice) => void
  game: 'chess' | 'xiangqi'
}) {
  const xiangqi = game === 'xiangqi'
  const choices: CasualClockChoice[] = [...Object.keys(CASUAL_CLOCKS) as CasualClockPreset[], 'CUSTOM']
  return <fieldset className={xiangqi ? 'xq-clock-options' : 'ranked-pool-cards casual-clock-options'}>
    <legend className="sr-only">Thể thức {xiangqi ? 'cờ tướng' : 'cờ vua'}</legend>
    {choices.map(key => {
      const preset = key === 'CUSTOM' ? null : CASUAL_CLOCKS[key], Icon = icons[key]
      const label = preset?.label ?? 'Tùy chỉnh', clock = preset?.clock ?? 'Tự chọn'
      const detail = !preset ? 'Tự đặt đồng hồ' : preset.turnSeconds > 0 ? `${preset.turnSeconds} giây/nước · Luật hệ thống` : 'Không giới hạn mỗi nước'
      return <label key={key} className={`${xiangqi ? 'xq-clock-option' : 'ranked-pool-card'} ${value === key ? 'selected' : ''}`}>
        <input className={xiangqi ? undefined : 'ranked-pool-input'} type="radio" name={`casual-${game}-clock`} value={key} checked={value === key} onChange={() => onChange(key)} aria-label={`${label}${preset ? ` ${clock}` : ''}`} />
        <Icon className={xiangqi ? 'xq-clock-art' : 'casual-clock-art'} strokeWidth={1.5} aria-hidden="true" />
        <strong className={xiangqi ? undefined : 'ranked-pool-clock'}>{clock}</strong>
        <span className={xiangqi ? undefined : 'ranked-pool-name'}>{label}</span>
        <small className={xiangqi ? undefined : 'ranked-pool-tagline'}>{detail}</small>
      </label>
    })}
  </fieldset>
}
