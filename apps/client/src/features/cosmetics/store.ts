import { create } from 'zustand'
import type { SkinTheme } from '@multigame/contracts/cosmetics'
export const useCosmeticSound = create<{ preset: NonNullable<SkinTheme['sound']>; setPreset: (preset: NonNullable<SkinTheme['sound']>) => void }>(set => ({
  preset: 'classic', setPreset: preset => set({ preset })
}))
