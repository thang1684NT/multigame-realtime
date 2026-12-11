import type { PublicRoomSummary } from '@multigame/contracts'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import RoomsPage from '../src/features/rooms'
import { useAppStore } from '../src/stores/app.store'

const base = {
  playerCount: 1,
  maxPlayers: 2,
  hostNickname: 'An',
  createdAt: '2026-12-11',
  locked: false,
  hasPassword: false
}
const rooms: PublicRoomSummary[] = [
  { ...base, code: 'K7M4P2', name: 'Caro tối nay', game: 'CARO', mode: 'CASUAL' },
  { ...base, code: 'N3H8Q5', name: 'Cờ vua leo rank', game: 'CHESS', mode: 'RANKED' },
  { ...base, code: 'R9T2W6', name: 'Vẽ đoán cuối tuần', game: 'PICTIONARY', mode: 'CASUAL' }
]

afterEach(() => {
  useAppStore.getState().set({ rooms: [], connected: false, connectionError: '' })
})

describe('Rooms browser page', () => {
  it('shows only casual rooms and filters by game and search text', () => {
    useAppStore.getState().set({ rooms, connected: true })
    render(
      <MemoryRouter>
        <RoomsPage />
      </MemoryRouter>
    )
    expect(screen.getByRole('button', { name: 'Tham gia phòng Caro tối nay' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tham gia phòng Cờ vua leo rank' })).toBeNull()
    expect(screen.getByText(/2 phòng phù hợp/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Vẽ đoán chữ' }))
    expect(screen.queryByRole('button', { name: 'Tham gia phòng Caro tối nay' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Tham gia phòng Vẽ đoán cuối tuần' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }))
    fireEvent.change(screen.getByLabelText('Tìm phòng theo tên hoặc mã'), {
      target: { value: 'không có' }
    })
    expect(screen.getByText('Không có phòng phù hợp với bộ lọc.')).toBeInTheDocument()
  })

  it('explains connection errors instead of an empty list', () => {
    useAppStore.getState().set({ rooms: [], connected: false, connectionError: 'Mất kết nối.' })
    render(
      <MemoryRouter>
        <RoomsPage />
      </MemoryRouter>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Mất kết nối.')
  })
})
