import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import LeaderboardPage from '../src/features/leaderboard/components/LeaderboardPage'
import { platformApi } from '../src/services/api'
import { useAppStore } from '../src/stores/app.store'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))

const clients: QueryClient[] = []
const viewer = { id: 'viewer-1', username: 'viewer', displayName: 'Người Xem', isGuest: false }

type Row = {
  id: string
  rating: number
  played: number
  rankedPlayed: number
  placementPlayed: number
  pool: string
  isBot: boolean
  player: { id: string; displayName: string; username: string | null; avatarUrl?: string }
}

const makeRow = (index: number, id: string, displayName: string): Row => ({
  id: 'rating-' + index,
  rating: 2600 - index * 100,
  played: 0,
  rankedPlayed: 240 - index * 20,
  placementPlayed: 10,
  pool: 'BLITZ',
  isBot: true,
  player: { id, displayName, username: null, avatarUrl: '/api/media/multigame/avatars/defaults/avatar-01-fox' }
})

const rows = [
  makeRow(0, viewer.id, viewer.displayName),
  makeRow(1, 'virtual-2', 'Minh Quân'),
  makeRow(2, 'virtual-3', 'Ngọc Mai'),
  makeRow(3, 'virtual-4', 'Hải Đăng')
]

function renderPage(path = '/leaderboard') {
  useAppStore.setState({ account: viewer, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async requestPath => {
    if (requestPath === '/seasons') return [] as never
    if (requestPath.startsWith('/leaderboards?')) return rows as never
    throw new Error('Unexpected API: ' + requestPath)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <LeaderboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

afterEach(() => {
  clients.splice(0).forEach(client => client.clear())
  vi.mocked(platformApi).mockReset()
})

it('ranks every player with a plausible match count and highlights the signed-in viewer', async () => {
  const { container } = renderPage()
  const board = screen.getByRole('region', { name: 'Bảng xếp hạng Cờ vua' })

  await waitFor(() => expect(within(board).getByText('Minh Quân')).toBeInTheDocument())

  expect(within(board).getByText('Bạn')).toBeInTheDocument()
  expect(container.querySelector('.lb-row-games')?.textContent).toBe('180 trận')
  const podiumCounts = [...board.querySelectorAll('.lb-podium-stats span')]
  expect(podiumCounts).toHaveLength(3)
  expect(podiumCounts.every(node => /trận Ranked$/.test(node.textContent ?? ''))).toBe(true)
  expect(board.textContent).not.toMatch(/\bBOT\b/i)
  expect(board.textContent).not.toMatch(/pikafish|stockfish|ab-?jchess/i)
  expect(container.querySelectorAll('.lb-row.is-me')).toHaveLength(0)
  expect(container.querySelectorAll('.lb-podium-card.is-me')).toHaveLength(1)
  expect(vi.mocked(platformApi)).toHaveBeenCalledWith(
    '/leaderboards?game=CHESS&pool=BLITZ&kind=ALL',
    undefined,
    'GET',
    expect.anything()
  )
})

it('shows the game-specific placement hint when a board is empty', async () => {
  useAppStore.setState({ account: viewer, sessionReady: true })
  vi.mocked(platformApi).mockImplementation(async requestPath => {
    if (requestPath === '/seasons') return [] as never
    if (requestPath.startsWith('/leaderboards?')) return [] as never
    throw new Error('Unexpected API: ' + requestPath)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/leaderboard?game=CARO']}>
        <LeaderboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  )

  expect(await screen.findByText('Bảng vàng đang chờ kỳ thủ đầu tiên')).toBeInTheDocument()
  expect(screen.getByText('Hoàn thành 3 trận Ranked để xuất hiện tại đây.')).toBeInTheDocument()
  expect(screen.queryByText(/phân hạng/)).not.toBeInTheDocument()
})
