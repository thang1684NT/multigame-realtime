import type { GameKey } from '@multigame/contracts'
import { create } from 'zustand'
type Dialog =
  | { kind: 'play'; game: GameKey }
  | {
      kind: 'create'
      game: GameKey
      visibility?: 'PUBLIC' | 'PRIVATE'
      mode?: 'CASUAL' | 'RANKED'
    }
  | { kind: 'join'; code?: string; password?: boolean }
  | null
export const useLobbyStore = create<{
  dialog: Dialog
  setDialog: (dialog: Dialog) => void
  queue: { game: GameKey; mode: 'CASUAL' | 'RANKED'; since: number } | null
  setQueue: (queue: { game: GameKey; mode: 'CASUAL' | 'RANKED'; since: number } | null) => void
}>((set) => ({
  dialog: null,
  setDialog: (dialog) => set({ dialog }),
  queue: null,
  setQueue: (queue) => set({ queue })
}))
