import type { CasualClockChoice } from '@multigame/contracts/clocks'
import { CasualClockPicker } from '../game-hub/components/CasualClockPicker'

export function XiangqiClockPicker({ value, onChange }: {
  value: CasualClockChoice
  onChange: (value: CasualClockChoice) => void
}) {
  return <CasualClockPicker game="xiangqi" value={value} onChange={onChange} />
}
