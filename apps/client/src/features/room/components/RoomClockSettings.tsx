import { CASUAL_CLOCKS, CASUAL_CLOCK_DEFAULT, type CasualClock, type CasualClockChoice, type CasualClockPreset } from '@multigame/contracts/clocks'
import { useState } from 'react'
import { Field, Input, Select } from '../../../components/ui/Field'

export function RoomClockSettings({ clock }: { clock?: Partial<CasualClock> }) {
  const initial = { ...CASUAL_CLOCK_DEFAULT, ...clock }
  const initialPreset = (Object.keys(CASUAL_CLOCKS) as CasualClockPreset[]).find(key => {
    const preset = CASUAL_CLOCKS[key]
    return preset.seconds === initial.timeSeconds && preset.increment === initial.increment && preset.turnSeconds === initial.turnSeconds
  })
  const [choice, setChoice] = useState<CasualClockChoice>(initialPreset ?? 'CUSTOM')
  const [minutes, setMinutes] = useState(initial.timeSeconds < 0 ? 20 : initial.timeSeconds / 60)
  const custom = choice === 'CUSTOM', preset = CASUAL_CLOCKS[custom ? 'RAPID' : choice]
  return <>
    <Field id="settings-clock-preset" label="Thể thức">
      <Select id="settings-clock-preset" value={choice} onChange={event => setChoice(event.target.value as CasualClockChoice)}>
        {Object.entries(CASUAL_CLOCKS).map(([key, value]) => <option key={key} value={key}>{value.label} · {value.clock}{value.turnSeconds > 0 ? ` · ${value.turnSeconds} giây/nước` : ''}</option>)}
        <option value="CUSTOM">Tùy chỉnh</option>
      </Select>
    </Field>
    {custom ? <div className="form-grid">
      <Field id="settings-clock-minutes" label="Phút mỗi bên"><Input id="settings-clock-minutes" type="number" min={0.5} max={90} step={0.5} required value={minutes} onChange={event => setMinutes(Number(event.target.value))} /></Field>
      <input type="hidden" name="seconds" value={minutes * 60} />
      <Field id="settings-clock-increment" label="Cộng giây sau nước đi"><Input id="settings-clock-increment" name="increment" type="number" min={0} max={60} required defaultValue={initial.increment} /></Field>
      <Field id="settings-clock-turn" label="Giới hạn mỗi nước (giây, 0 = tắt)"><Input id="settings-clock-turn" name="turnSeconds" type="number" min={0} max={300} required defaultValue={initialPreset ? 0 : initial.turnSeconds} /></Field>
    </div> : <>
      <input type="hidden" name="seconds" value={preset.seconds} />
      <input type="hidden" name="increment" value={preset.increment} />
      <input type="hidden" name="turnSeconds" value={preset.turnSeconds} />
    </>}
  </>
}
