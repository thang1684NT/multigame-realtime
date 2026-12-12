import { create } from 'zustand'

function read(key: string, fallback: string) {
  try { return localStorage.getItem('multigame-xiangqi-' + key) ?? fallback } catch { return fallback }
}
function save(key: string, value: string) {
  try { localStorage.setItem('multigame-xiangqi-' + key, value) } catch { /* Optional preferences. */ }
}

export const useXiangqiUi = create<{
  flipped: boolean
  expanded: boolean
  sound: boolean
  setExpanded: (expanded: boolean) => void
  flip: () => void
  toggleSound: () => void
}>(set => ({
  flipped: false,
  expanded: false,
  sound: read('sound', 'true') !== 'false',
  setExpanded: expanded => set({ expanded }),
  flip: () => set(state => ({ flipped: !state.flipped })),
  toggleSound: () => set(state => { save('sound', String(!state.sound)); return { sound: !state.sound } })
}))
