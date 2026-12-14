import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AdminAudit,
  AdminPage,
  AdminUserDetail as Detail
} from '@multigame/contracts/admin'
import type { Match } from '../src/features/game/types'

const platformApi = vi.fn()
vi.mock('../src/services/api', () => ({ platformApi: (...args: unknown[]) => platformApi(...args) }))

import AdminUserDetail from '../src/features/admin/components/AdminUserDetail'
import { useAppStore } from '../src/stores/app.store'

const detail = (): Detail => ({
  user: {
    id: 'u1',
    username: 'player_one',
    displayName: 'Người chơi Một',
    email: null,
    avatarUrl: null,
    role: 'PLAYER',
    isGuest: false,
    online: false,
    bannedUntil: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    managedByEnv: false,
    balance: 0,
    ownedSkins: 0
  },
  ratings: [],
  recentMatches: [],
  audit: [],
  banHistory: [],
  suggestedBanDays: 1,
  appeals: []
})

const match = (id: string, game: string): Match => ({
  id,
  game: game as Match['game'],
  mode: 'CASUAL',
  status: 'FINISHED',
  roomCode: 'ABC123',
  startedAt: '2026-12-01T00:00:00.000Z',
  endedAt: '2026-12-01T00:01:00.000Z',
  participants: [],
  result: { winners: [], draw: true, reason: 'DRAW' }
})

const auditRow = (id: string, actorName: string): AdminAudit => ({
  id,
  actorId: 'a1',
  actorName,
  action: 'USER_BAN',
  targetId: 'u1',
  targetName: 'Người chơi Một',
  details: {},
  createdAt: '2026-12-01T00:00:00.000Z'
})

const page = <T,>(items: T[], pageNumber: number): AdminPage<T> => ({
  items,
  total: 6,
  page: pageNumber,
  pageSize: 5,
  pageCount: 2
})

const requests = () => platformApi.mock.calls.map((call) => call[0] as string)
const section = (heading: string) =>
  screen.getByRole('heading', { name: heading }).closest('section') as HTMLElement

beforeEach(() => {
  platformApi.mockReset()
  useAppStore.setState({
    account: { id: 'me', role: 'ADMIN', displayName: 'Quản trị viên', username: 'admin' },
    sessionReady: true
  } as never)
  platformApi.mockImplementation(async (path: string) => {
    if (path === '/admin/users/u1') return detail()
    if (path.startsWith('/admin/matches?')) {
      const query = new URLSearchParams(path.split('?')[1]),
        pageNumber = Number(query.get('page'))
      return pageNumber === 1
        ? page(
            Array.from({ length: 5 }, (_, n) => match('m' + n, 'CHESS')),
            1
          )
        : page([match('m5', 'XIANGQI')], 2)
    }
    if (path.startsWith('/admin/audit?')) {
      const query = new URLSearchParams(path.split('?')[1]),
        pageNumber = Number(query.get('page'))
      return pageNumber === 1
        ? page(
            Array.from({ length: 5 }, (_, n) => auditRow('a' + n, 'Quản trị viên ' + n)),
            1
          )
        : page([auditRow('a5', 'Quản trị viên cuối')], 2)
    }
    throw new Error('Unexpected request: ' + path)
  })
})

describe('admin user detail', () => {
  it('paginates recent matches and audit history independently', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/admin/users/u1']}>
          <Routes>
            <Route path="/admin/users/:id" element={<AdminUserDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
    expect(await screen.findByText('Quản trị viên 4')).toBeInTheDocument()
    expect(within(section('Trận đấu gần đây')).getAllByText('Cờ vua')).toHaveLength(5)
    expect(within(section('Trận đấu gần đây')).getByText('1–5 trong 6')).toBeInTheDocument()
    expect(within(section('Lịch sử quản trị')).getByText('1–5 trong 6')).toBeInTheDocument()

    fireEvent.click(within(section('Trận đấu gần đây')).getByLabelText('Trang tiếp'))
    expect(await screen.findByText('Cờ tướng')).toBeInTheDocument()
    expect(within(section('Trận đấu gần đây')).queryByText('Cờ vua')).not.toBeInTheDocument()
    expect(requests()).toContain('/admin/matches?accountId=u1&page=2&pageSize=5')
    // Changing the match page keeps the audit page request unchanged.
    expect(requests().filter((path) => path.startsWith('/admin/audit?'))).toEqual([
      '/admin/audit?targetId=u1&page=1&pageSize=5'
    ])

    fireEvent.click(within(section('Lịch sử quản trị')).getByLabelText('Trang tiếp'))
    expect(await screen.findByText('Quản trị viên cuối')).toBeInTheDocument()
    expect(screen.queryByText('Quản trị viên 4')).not.toBeInTheDocument()
    expect(requests()).toContain('/admin/audit?targetId=u1&page=2&pageSize=5')
    expect(requests()).toContain('/admin/matches?accountId=u1&page=2&pageSize=5')
  })
})
