import { useAppStore } from '../../../stores/app.store'
export function useSession() {
  const account = useAppStore((state) => state.account),
    ready = useAppStore((state) => state.sessionReady)
  return { account, ready, registered: Boolean(account && !account.isGuest) }
}
