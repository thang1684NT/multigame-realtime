import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { usePlayerCosmetics } from '../src/features/cosmetics/hooks/useCosmetics'
import { useAppStore } from '../src/stores/app.store'
import { platformApi } from '../src/services/api'
import type { PlayerInfo } from '@multigame/contracts'
import type { SkinItem } from '@multigame/contracts/cosmetics'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))
afterEach(() => { vi.resetAllMocks(); useAppStore.setState({ account: null, sessionReady: false }) })

it('uses only the viewer frame, including when the opponent has a different frame', async () => {
  const local = { id: 'local-frame', category: 'PLAYER_FRAME', theme: {} } as SkinItem
  const remote = { id: 'remote-frame', category: 'PLAYER_FRAME', theme: {} } as SkinItem
  useAppStore.setState({ account: { id: 'viewer', username: 'viewer', displayName: 'Viewer', isGuest: false }, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async path => path === '/cosmetics/inventory'
    ? { balance: 0, items: [], equipped: { PLAYER_FRAME: local } }
    : { avatarPath: 'avatar.png', equipped: { PLAYER_FRAME: remote } } as never)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result, rerender } = renderHook(() => usePlayerCosmetics([{ accountId: 'opponent' }, { isBot: true }] as PlayerInfo[]), { wrapper })
  await waitFor(() => expect(result.current.frame?.id).toBe('local-frame'))
  await waitFor(() => expect(result.current.players.opponent?.avatarPath).toBe('avatar.png'))
  expect(result.current.players.opponent).not.toHaveProperty('equipped')
  // A second viewer without a frame must not inherit the first viewer's cosmetics.
  vi.mocked(platformApi).mockImplementation(async path => path === '/cosmetics/inventory'
    ? { balance: 0, items: [], equipped: {} }
    : { avatarPath: 'avatar.png', equipped: { PLAYER_FRAME: remote } } as never)
  useAppStore.setState({ account: { id: 'opponent-viewer', username: 'opponent', displayName: 'Opponent', isGuest: false } })
  rerender()
  await waitFor(() => expect(result.current.frame).toBeUndefined())
  client.clear()
})
