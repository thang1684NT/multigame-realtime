export type CasualClockPreset = 'BULLET' | 'BLITZ' | 'RAPID' | 'STANDARD'
export type CasualClockChoice = CasualClockPreset | 'CUSTOM'
export type CasualClock = { timeSeconds: number; increment: number; turnSeconds: number }
export const CASUAL_CLOCKS: Record<CasualClockPreset, { label: string; clock: string; seconds: number; increment: number; turnSeconds: number }>
export const CASUAL_CLOCK_DEFAULT: CasualClock
