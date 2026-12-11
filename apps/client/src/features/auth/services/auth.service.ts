import { platformApi, type Player } from '../../../services/api'
import { useAppStore } from '../../../stores/app.store'
export const authService = {
  login: (input: { login: string; password: string }) => platformApi<Player>('/auth/login', input),
  register: (input: { username: string; email: string; displayName: string; password: string }) =>
    platformApi<Player>('/auth/register', input),
  logout: async () => {
    await platformApi('/auth/logout', {})
    window.dispatchEvent(new Event('session-changed'))
  },
  apply: (account: Player) => {
    useAppStore.getState().set({ account })
    useAppStore.getState().setNickname(account.displayName)
    window.dispatchEvent(new Event('session-changed'))
  }
}
