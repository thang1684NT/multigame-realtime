import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const platformApi = vi.fn()
const createLobbySocket = vi.fn()
const ensureGuestSession = vi.fn()
vi.mock('../src/services/api', () => ({ platformApi: (...args: unknown[]) => platformApi(...args) }))
vi.mock('../src/lib/socket', () => ({
  createLobbySocket: (...args: unknown[]) => createLobbySocket(...args),
  ensureGuestSession: (...args: unknown[]) => ensureGuestSession(...args),
  lobbyClient: {}
}))

import { SocketProvider } from '../src/app/providers/SocketProvider'
import { useAppStore } from '../src/stores/app.store'
import { matchReasonLabel } from '../src/features/admin/labels'

beforeEach(() => {
  platformApi.mockReset()
  createLobbySocket.mockReset()
  ensureGuestSession.mockReset()
  useAppStore.setState({ account: null, sessionReady: false } as never)
})

describe('admin area session', () => {
  it('loads the session over HTTP and never opens the lobby socket or creates a guest', async () => {
    platformApi.mockResolvedValue({ id: 'a1', role: 'ADMIN', displayName: 'Admin', isGuest: false })
    render(
      <MemoryRouter initialEntries={['/admin/users']}>
        <SocketProvider>
          <p>admin</p>
        </SocketProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(useAppStore.getState().sessionReady).toBe(true))
    expect(platformApi).toHaveBeenCalledWith('/me')
    expect(useAppStore.getState().account).toMatchObject({ id: 'a1', role: 'ADMIN' })
    expect(createLobbySocket).not.toHaveBeenCalled()
    expect(ensureGuestSession).not.toHaveBeenCalled()
  })

  it('marks the session ready but signed out when /me is rejected, so the guard can redirect to admin login', async () => {
    platformApi.mockRejectedValue(Object.assign(new Error('401'), { status: 401 }))
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <SocketProvider>
          <p>admin</p>
        </SocketProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(useAppStore.getState().sessionReady).toBe(true))
    expect(useAppStore.getState().account).toBeNull()
    expect(createLobbySocket).not.toHaveBeenCalled()
  })
})

describe('match finish reasons', () => {
  it('labels engine reasons in Vietnamese and falls back to the raw code', () => {
    expect(matchReasonLabel('CHECKMATE')).toBe('Chiếu hết')
    expect(matchReasonLabel('ADMIN_CLOSED')).toBe('Quản trị viên đóng phòng')
    expect(matchReasonLabel('REPETITION')).toContain('hòa')
    expect(matchReasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })
})
