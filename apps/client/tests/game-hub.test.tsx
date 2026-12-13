import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GameHubPage from '../src/features/game-hub'
import { useLobbyStore } from '../src/features/lobby/stores/lobby.store'
import type { Account } from '../src/features/auth/types'
import { useAppStore } from '../src/stores/app.store'
import { CHESS_CASUAL_DEFAULT } from '@multigame/contracts/chess'

const socketApi = vi.hoisted(() => ({ command: vi.fn() }))
vi.mock('../src/lib/socket', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/socket')>()
  return { ...actual, lobbyClient: { ...actual.lobbyClient, command: socketApi.command } }
})
const httpApi = vi.hoisted(() => ({ platformApi: vi.fn() }))
vi.mock('../src/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/api')>()
  return { ...actual, platformApi: httpApi.platformApi }
})

const guest: Account = { id: 'guest-1', username: null, displayName: 'Khách', isGuest: true }
const member: Account = {
  id: 'acc-1',
  username: 'an',
  displayName: 'An',
  ratings: [{ game: 'CHESS', rating: 1320, played: 7, wins: 4, losses: 3, draws: 0 }]
}

function renderHub(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/games/:game" element={<GameHubPage />} />
          <Route path="/" element={<p>Trang chủ</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function prepare(account: Account | null) {
  const emit = vi.fn()
  useAppStore.getState().set({
    account,
    sessionReady: true,
    connected: true,
    room: null,
    rooms: [],
    socket: { emit } as unknown as Socket
  })
  return emit
}

afterEach(() => {
  useLobbyStore.getState().setDialog(null)
  useLobbyStore.getState().setQueue(null)
  useAppStore.getState().set({ account: null, sessionReady: false, connected: false, socket: null })
  vi.clearAllMocks()
})

describe('Game hub', () => {
  it('starts casual matchmaking from the hero quick play button', async () => {
    prepare(guest)
    socketApi.command.mockResolvedValue({ waiting: true })
    httpApi.platformApi.mockResolvedValue(null)
    renderHub('/games/chess')
    expect(screen.getByRole('heading', { name: 'Cờ vua', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Giải trí' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    await waitFor(() =>
      expect(socketApi.command).toHaveBeenCalledWith(expect.anything(), 'matchmaking:join', {
        game: 'CHESS',
        mode: 'CASUAL',
        xuStake: 200,
        clock: CHESS_CASUAL_DEFAULT
      })
    )
    await waitFor(() =>
      expect(useLobbyStore.getState().queue).toMatchObject({ game: 'CHESS', mode: 'CASUAL' })
    )
  })

  it('gates ranked play for guests and shows saved Elo for members', async () => {
    prepare(guest)
    httpApi.platformApi.mockResolvedValue(null)
    const { unmount } = renderHub('/games/chess?mode=ranked')
    expect(await screen.findByText('Đăng nhập để đấu xếp hạng')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tìm trận xếp hạng' })).toBeDisabled()
    unmount()

    prepare(member)
    renderHub('/games/chess?mode=ranked')
    expect((await screen.findAllByText('1320')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Tìm trận xếp hạng' })).toBeEnabled()
  })

  it('switches to the party tab and offers creating a team', async () => {
    prepare(guest)
    httpApi.platformApi.mockResolvedValue(null)
    renderHub('/games/caro')
    fireEvent.click(screen.getByRole('tab', { name: 'Tổ đội' }))
    expect(await screen.findByRole('heading', { name: 'Tổ đội' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Tạo tổ đội' })).toBeInTheDocument()
  })

  it('sends unknown game slugs back to the lobby', () => {
    prepare(null)
    renderHub('/games/khong-co')
    expect(screen.getByText('Trang chủ')).toBeInTheDocument()
  })
})
