import { create } from 'zustand'
export const useChessUiStore = create<{
  error: string
  busy: boolean
  setError: (error: string) => void
  setBusy: (busy: boolean) => void
}>((set) => ({
  error: '',
  busy: false,
  setError: (error) => set({ error }),
  setBusy: (busy) => set({ busy })
}))
