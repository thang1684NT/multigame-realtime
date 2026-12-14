import { QueryClient } from '@tanstack/react-query'
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: false }
  }
})

export function refreshMatchQueries() {
  for (const key of ['me', 'history', 'progress', 'xu-missions', 'xu-wallet', 'my-xu-ledger', 'notifications', 'leaderboard']) {
    void queryClient.invalidateQueries({ queryKey: [key] })
  }
}
