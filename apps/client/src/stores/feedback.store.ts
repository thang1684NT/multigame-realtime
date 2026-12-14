import { create } from 'zustand'
type Toast = { id: number; message: string; tone: 'success' | 'error' | 'info' }
export const useFeedbackStore = create<{ toasts: Toast[]; dismiss: (id: number) => void }>(
  (set) => ({
    toasts: [],
    dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }))
  })
)
export function toast(message: string, tone: Toast['tone'] = 'success') {
  const id = Date.now() + Math.random()
  useFeedbackStore.setState((state) => ({
    toasts: [...state.toasts.slice(-3), { id, message, tone }]
  }))
  window.setTimeout(() => useFeedbackStore.getState().dismiss(id), 5000)
}
