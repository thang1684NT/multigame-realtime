import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import HistoryPage from '../src/features/game/components/HistoryPage'
import { platformApi } from '../src/services/api'
import { useAppStore } from '../src/stores/app.store'

vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))

const api = vi.mocked(platformApi)
const match = {
  id: 'first', game: 'CARO', mode: 'RANKED', status: 'FINISHED',
  participants: [{ socketId: 'x', nickname: 'An' }, { socketId: 'o', nickname: 'Bình' }],
  endedAt: '2026-02-01T12:00:00Z', result: { draw: true, winners: [] }
}
const page = { items: [match], nextCursor: null }
const button = (name: string) => screen.getByRole('button', { name })

function renderHistory() {
  useAppStore.setState({ sessionReady: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(<QueryClientProvider client={client}><HistoryPage /></QueryClientProvider>)
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  api.mockReset()
  useAppStore.setState(useAppStore.getInitialState())
})

it('uses both filters for older pages, preserves existing rows on failure and resets the cursor', async () => {
  api.mockResolvedValueOnce({ items: [], nextCursor: null })
    .mockResolvedValueOnce({ items: [], nextCursor: null })
    .mockResolvedValueOnce({ ...page, nextCursor: 'first' })
    .mockRejectedValueOnce(new Error('Không tải được trang tiếp theo'))
    .mockResolvedValueOnce({
      items: [{ ...match, id: 'second', status: 'ABORTED', result: null }],
      nextCursor: null
    })
    .mockResolvedValueOnce({ items: [], nextCursor: null })
  renderHistory()
  await screen.findByText('Ván đầu tiên đang chờ')
  fireEvent.click(screen.getByRole('combobox', { name: 'Trò chơi' }))
  fireEvent.click(screen.getByRole('option', { name: 'Caro' }))
  await screen.findByText('Không có trận phù hợp')
  fireEvent.click(screen.getByRole('combobox', { name: 'Chế độ' }))
  fireEvent.click(screen.getByRole('option', { name: 'Xếp hạng' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Tải trận cũ hơn' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được trang tiếp theo')
  expect(button('Xem lại')).toBeEnabled()
  fireEvent.click(button('Thử lại'))
  await screen.findByText('Ván đã hủy · Không tính Elo')
  expect(screen.getAllByRole('button', { name: 'Xem lại' })[1]).toBeDisabled()
  fireEvent.click(button('Xóa bộ lọc'))
  await screen.findByText('Ván đầu tiên đang chờ')
  const base = '/matches?page=1&limit=20'
  const filtered = base + '&game=CARO&mode=RANKED'
  expect(api.mock.calls.map(([url]) => url)).toEqual([
    base, base + '&game=CARO', filtered, filtered + '&before=first', filtered + '&before=first', base
  ])
})

it('starts paused, advances the board at the chosen speed and stops on pause, seek, end and close', async () => {
  api.mockResolvedValueOnce(page).mockResolvedValue({
    ...match,
    finalState: {},
    actions: [
      { type: 'caro:move', actor: 'x', payload: { row: 1, col: 2 } },
      { type: 'caro:move', actor: 'o', payload: { row: 1, col: 3 } }
    ]
  })
  renderHistory()
  fireEvent.click(await screen.findByRole('button', { name: 'Xem lại' }))
  const slider = await screen.findByRole('slider', { name: 'Nước 0/2' })
  const grid = within(screen.getByRole('grid'))
  vi.useFakeTimers()
  function advance(ms: number) {
    act(() => { vi.advanceTimersByTime(ms) })
  }
  advance(2000)
  expect(slider).toHaveValue('0')
  fireEvent.click(button('Phát'))
  fireEvent.change(screen.getByLabelText('Tốc độ phát'), { target: { value: '2' } })
  advance(499)
  expect(slider).toHaveValue('0')
  advance(1)
  expect(grid.getByText('X')).toBeInTheDocument()
  fireEvent.click(button('Tạm dừng'))
  advance(1000)
  expect(slider).toHaveValue('1')
  fireEvent.click(button('Phát'))
  advance(500)
  expect(grid.getByText('O')).toBeInTheDocument()
  expect(button('Nước tiếp theo')).toBeDisabled()
  fireEvent.click(button('Phát lại từ đầu'))
  expect(slider).toHaveValue('0')
  fireEvent.change(slider, { target: { value: '1' } })
  advance(1000)
  expect(slider).toHaveValue('1')
  fireEvent.click(button('Đến cuối ván'))
  expect(slider).toHaveValue('2')
  fireEvent.click(button('Về đầu ván'))
  expect(button('Nước trước')).toBeDisabled()
  fireEvent.click(button('Phát'))
  fireEvent.click(button('Đóng hộp thoại'))
  expect(screen.queryByRole('dialog')).toBeNull()
  vi.useRealTimers()
  fireEvent.click(button('Xem lại'))
  expect(await screen.findByRole('slider')).toHaveValue('0')
  expect(button('Phát')).toBeEnabled()
})

it('retries a failed replay and shows only the final drawing and scores for Pictionary', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const drawing = { ...match, game: 'PICTIONARY' }
  api.mockResolvedValueOnce({ ...page, items: [drawing] })
    .mockRejectedValueOnce(new Error('Không tải được ván đấu'))
    .mockResolvedValueOnce({
      ...drawing,
      actions: [{ type: 'guess' }],
      finalState: { strokes: [], scores: { x: { nickname: 'An', score: 90 } } }
    })
  renderHistory()
  fireEvent.click(await screen.findByRole('button', { name: 'Xem lại' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được ván đấu')
  fireEvent.click(button('Thử lại'))
  expect(await screen.findByLabelText('Bản vẽ cuối ván')).toBeInTheDocument()
  expect(screen.getByText('90')).toBeInTheDocument()
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull()
  expect(button('Tải replay JSON')).toBeEnabled()
})
