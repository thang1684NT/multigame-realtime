import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import FriendsPage from '../src/features/friendship/components/FriendsPage'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { queryClient } from '../src/lib/query-client'
import { platformApi } from '../src/services/api'
import { useAppStore } from '../src/stores/app.store'
import type { Friend } from '../src/features/friendship/types'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))
vi.mock('../src/features/room/hooks/useRoomActions', () => ({
  useRoomActions: () => ({ command: vi.fn() })
}))

const viewer = { id: 'viewer-1', username: 'viewer', displayName: 'Người Xem', isGuest: false }
const target = { id: 'player-2', username: 'minhquan', displayName: 'Minh Quân' }

function renderPage(path = '/friends') {
  useAppStore.setState({ account: viewer, sessionReady: true, room: null })
  queryClient.clear()
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <DialogProvider>
          <FriendsPage />
        </DialogProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function searchFor(text: string) {
  fireEvent.change(screen.getByLabelText('Tìm người chơi theo username'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Tìm' }))
}

afterEach(() => {
  queryClient.clear()
  vi.mocked(platformApi).mockReset()
})

it('turns the send button into “Đã gửi” and allows taking the invitation back', async () => {
  let relations: Friend[] = []
  vi.mocked(platformApi).mockImplementation(async (path, body, method) => {
    if (path === '/parties/mine') return null as never
    if (path === '/friends' && (method === 'GET' || !method)) return relations as never
    if (path === '/friends' && method === 'POST') {
      const { targetId } = body as { targetId: string }
      relations = [{ id: 'friend-1', requesterId: viewer.id, status: 'PENDING', player: target as never }]
      expect(targetId).toBe(target.id)
      return {} as never
    }
    if (path === '/friends/friend-1' && method === 'PATCH') {
      expect(body).toEqual({ action: 'REMOVE' })
      relations = []
      return {} as never
    }
    if (path.startsWith('/players?query=')) return [target] as never
    throw new Error('Unexpected API: ' + path + ' ' + method)
  })

  renderPage()
  await waitFor(() => expect(screen.getByText('Chưa có người bạn nào')).toBeInTheDocument())

  searchFor('minhquan')
  const send = await screen.findByRole('button', { name: 'Kết bạn' })
  fireEvent.click(send)

  const cancel = await screen.findByRole('button', { name: 'Hủy lời mời' })
  expect(screen.getByText('Đã gửi', { selector: '.fr-chip' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Kết bạn' })).not.toBeInTheDocument()

  fireEvent.click(cancel)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Kết bạn' })).toBeInTheDocument())
  expect(screen.queryByText('Đã gửi', { selector: '.fr-chip' })).not.toBeInTheDocument()
  expect(vi.mocked(platformApi)).toHaveBeenCalledWith('/friends/friend-1', { action: 'REMOVE' }, 'PATCH')
})

it('lists sent invitations in the sent tab and can cancel them there', async () => {
  let relations: Friend[] = [
    { id: 'friend-9', requesterId: viewer.id, status: 'PENDING', player: target as never }
  ]
  vi.mocked(platformApi).mockImplementation(async (path, body, method) => {
    if (path === '/parties/mine') return null as never
    if (path === '/friends' && (method === 'GET' || !method)) return relations as never
    if (path === '/friends/friend-9' && method === 'PATCH') {
      expect(body).toEqual({ action: 'REMOVE' })
      relations = []
      return {} as never
    }
    throw new Error('Unexpected API: ' + path + ' ' + method)
  })

  renderPage('/friends?tab=sent')
  expect(await screen.findByText('Minh Quân')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: /Đã gửi/ })).toHaveAttribute('aria-selected', 'true')

  fireEvent.click(screen.getByRole('button', { name: 'Hủy lời mời' }))
  expect(await screen.findByText('Bạn chưa gửi lời mời nào')).toBeInTheDocument()
})

it('shows incoming invitations on the requests tab with accept and decline actions', async () => {
  vi.mocked(platformApi).mockImplementation(async (path, _body, method) => {
    if (path === '/parties/mine') return null as never
    if (path === '/friends' && (method === 'GET' || !method)) {
      return [{ id: 'friend-3', requesterId: target.id, status: 'PENDING', player: target }] as never
    }
    throw new Error('Unexpected API: ' + path + ' ' + method)
  })

  renderPage('/friends?tab=requests')
  expect(await screen.findByRole('button', { name: 'Chấp nhận' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument()
  expect(screen.getByText('Muốn kết bạn')).toBeInTheDocument()
})
