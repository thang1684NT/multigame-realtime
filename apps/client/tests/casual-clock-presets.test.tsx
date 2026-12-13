import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChessCasualLobby } from '../src/features/chess-ranks/ChessCasualLobby'
import { XiangqiCasualLobby } from '../src/features/xiangqi/XiangqiCasualLobby'
import { RoomClockSettings } from '../src/features/room/components/RoomClockSettings'
import { useLobbyStore } from '../src/features/lobby/stores/lobby.store'
import { useAppStore } from '../src/stores/app.store'

afterEach(() => { cleanup(); useLobbyStore.getState().setDialog(null) })

function renderLobby(game: 'CHESS' | 'XIANGQI', search = '') {
  const onQueue = vi.fn(), onCreate = vi.fn()
  useAppStore.getState().set({ room: null, rooms: [], account: null, connected: true })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/?' + search]}>
      {game === 'CHESS' ? <ChessCasualLobby canStart busy={false} onQueue={onQueue} onCreate={onCreate} onJoin={vi.fn()} /> : <XiangqiCasualLobby canStart busy={false} variant="OPEN" onVariantChange={vi.fn()} onQueue={onQueue} />}
    </MemoryRouter>
  </QueryClientProvider>)
  return { onQueue, onCreate }
}

describe.each(['CHESS', 'XIANGQI'] as const)('%s casual clock picker', game => {
  it('defaults to 20+0 with the system cap while keeping the turn input out of the main screen', () => {
    const { onQueue } = renderLobby(game, 'turn=300')
    expect(screen.getByRole('radio', { name: 'Cờ nhanh 20+0' })).toBeChecked()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    expect(onQueue).toHaveBeenCalledWith({ timeSeconds: 1200, increment: 0, turnSeconds: 60 }, ...(game === 'XIANGQI' ? [200] : []))
  })

  it.each([
    ['Siêu chớp 2+1', 120, 1], ['Cờ chớp 5+2', 300, 2], ['Cờ tiêu chuẩn 60+30', 3600, 30]
  ] as const)('sends %s without inheriting the system turn cap for matchmaking and room creation', (name, timeSeconds, increment) => {
    const { onQueue, onCreate } = renderLobby(game, 'turn=60')
    fireEvent.click(screen.getByRole('radio', { name }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    expect(onQueue).toHaveBeenCalledWith({ timeSeconds, increment, turnSeconds: 0 }, ...(game === 'XIANGQI' ? [200] : []))
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phòng' }))
    if (game === 'CHESS') expect(onCreate).toHaveBeenCalledWith({ timeSeconds, increment, turnSeconds: 0 })
    else expect(useLobbyStore.getState().dialog).toMatchObject({ kind: 'create', clock: { timeSeconds, increment, turnSeconds: 0 } })
  })

  it('offers the turn limit only in Custom, defaults it to off and accepts a 90-minute clock', () => {
    const { onQueue } = renderLobby(game)
    fireEvent.click(screen.getByRole('radio', { name: 'Tùy chỉnh', exact: true }))
    const turn = screen.getByRole('spinbutton', { name: 'Giới hạn mỗi nước (giây, 0 = tắt)' })
    expect(turn).toHaveValue(0)
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Phút mỗi bên' }), { target: { value: '90' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Cộng giây' }), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    expect(onQueue).toHaveBeenLastCalledWith({ timeSeconds: 5400, increment: 30, turnSeconds: 0 }, ...(game === 'XIANGQI' ? [200] : []))
    fireEvent.change(turn, { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    expect(onQueue).toHaveBeenLastCalledWith({ timeSeconds: 5400, increment: 30, turnSeconds: 45 }, ...(game === 'XIANGQI' ? [200] : []))
    fireEvent.change(turn, { target: { value: '5' } })
    expect(screen.getByRole('button', { name: 'Chơi ngay' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Cờ nhanh 20+0' }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ngay' }))
    expect(onQueue).toHaveBeenLastCalledWith({ timeSeconds: 1200, increment: 0, turnSeconds: 60 }, ...(game === 'XIANGQI' ? [200] : []))
  })
})

it('keeps the selected clock in room forms and clears the cap when a standard preset is selected', () => {
  const { container } = render(<form><RoomClockSettings clock={{ timeSeconds: 1200, increment: 0, turnSeconds: 60 }} /></form>)
  const form = container.querySelector('form')!
  expect(new FormData(form).get('turnSeconds')).toBe('60')
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('combobox', { name: 'Thể thức' }))
  fireEvent.click(screen.getByRole('option', { name: 'Cờ tiêu chuẩn · 60+30' }))
  expect(new FormData(form).get('seconds')).toBe('3600')
  expect(new FormData(form).get('increment')).toBe('30')
  expect(new FormData(form).get('turnSeconds')).toBe('0')
  fireEvent.click(screen.getByRole('combobox', { name: 'Thể thức' }))
  fireEvent.click(screen.getByRole('option', { name: 'Tùy chỉnh' }))
  expect(screen.getByRole('spinbutton', { name: 'Giới hạn mỗi nước (giây, 0 = tắt)' })).toHaveValue(0)
})
