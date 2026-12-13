import type { GameKey } from '@multigame/contracts'
import { create } from 'zustand'
import type { ChessPool, ChessCasualClock } from '@multigame/contracts/chess'
import type { XiangqiVariant } from '@multigame/contracts/xiangqi'
type Queue = { game: GameKey; mode: 'CASUAL' | 'RANKED'; since: number; pool?: ChessPool; clock?: ChessCasualClock; variant?: XiangqiVariant; xuStake?: number }
type Dialog =
  | { kind: 'play'; game: GameKey }
  | {
      kind: 'create'
      game: GameKey
      visibility?: 'PUBLIC' | 'PRIVATE'
      mode?: 'CASUAL' | 'RANKED'
      variant?: XiangqiVariant
      clock?: ChessCasualClock
      xuStake?: number
    }
  | { kind: 'join'; code?: string; password?: boolean; spectator?: boolean }
  | null
export const useLobbyStore = create<{
  dialog: Dialog
  setDialog: (dialog: Dialog) => void
  queue: Queue | null
  setQueue: (queue: Queue | null) => void
}>((set) => ({
  dialog: null,
  setDialog: (dialog) => set({ dialog }),
  queue: null,
  setQueue: (queue) => set({ queue })
}))
