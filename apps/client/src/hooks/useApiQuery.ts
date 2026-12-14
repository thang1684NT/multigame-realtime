import { useQuery } from '@tanstack/react-query'
import { platformApi } from '../services/api'
import { useAppStore } from '../stores/app.store'
export function useApiQuery<T>(key: string | readonly (string | number)[], path: string, enabled = true, poll?: number) {
  const ready = useAppStore((state) => state.sessionReady),
    accountId = useAppStore((state) => state.account?.id)
  return useQuery<T>({
    queryKey: [...(Array.isArray(key) ? key : [key]), accountId, path],
    queryFn: ({ signal }) => platformApi<T>(path, undefined, 'GET', signal),
    enabled: ready && enabled,
    refetchInterval: poll
  })
}
