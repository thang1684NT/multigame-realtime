import type { SkinLoadout } from '@multigame/contracts/cosmetics'

export function resolveSkinEffects(loadout: SkinLoadout = {}) {
  const capture = loadout.CAPTURE_EFFECT?.theme
  const board = loadout.BOARD?.theme
  const sakura = capture?.preset === 'sakura'
  return {
    capture: capture?.captureEffect ?? (sakura ? 'sakura-blossom' : 'classic'),
    finisher: capture?.finisherEffect ?? (sakura ? 'sakura-moonfall' : 'classic'),
    announcement: capture?.announcementStyle ?? board?.announcementStyle ?? (sakura || board?.preset === 'sakura' ? 'sakura-scroll' : 'classic'),
    duration: capture?.announcementMs ?? board?.announcementMs ?? 2800,
    intensity: capture?.effectIntensity ?? 1
  }
}
export type SkinEffects = ReturnType<typeof resolveSkinEffects>
export type CaptureEvent = { key: string; square: string; piece: string; name: string }
export type FinishEvent = { key: string; square: string; reason: string | null }
