import { CASUAL_CLOCKS, type CasualClock, type CasualClockChoice, type CasualClockPreset } from '@multigame/contracts/clocks'
import { useSearchParams } from 'react-router-dom'

export function useCasualClock() {
  const [params, setParams] = useSearchParams()
  const set = (key: string, value: string) => setParams(previous => {
    const next = new URLSearchParams(previous)
    next.set(key, value)
    return next
  }, { replace: true })
  const requested = params.get('clock') ?? 'RAPID'
  const selectedClock: CasualClockChoice = requested === 'CUSTOM' ? 'CUSTOM' : Object.hasOwn(CASUAL_CLOCKS, requested) ? requested as CasualClockPreset : 'RAPID'
  const custom = selectedClock === 'CUSTOM'
  const preset = CASUAL_CLOCKS[custom ? 'RAPID' : selectedClock]
  const clock: CasualClock = {
    timeSeconds: custom ? Number(params.get('minutes') ?? 20) * 60 : preset.seconds,
    increment: custom ? Number(params.get('increment') ?? 0) : preset.increment,
    turnSeconds: custom ? Number(params.get('turn') ?? 0) : preset.turnSeconds
  }
  const validClock = Number.isInteger(clock.timeSeconds) && clock.timeSeconds >= 30 && clock.timeSeconds <= 5400 &&
    Number.isInteger(clock.increment) && clock.increment >= 0 && clock.increment <= 60 &&
    Number.isInteger(clock.turnSeconds) && (clock.turnSeconds === 0 || clock.turnSeconds >= 10 && clock.turnSeconds <= 300)
  return { params, set, selectedClock, custom, clock, validClock }
}
