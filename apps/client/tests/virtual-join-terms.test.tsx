import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import { afterEach, expect, it, vi } from 'vitest'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { useLobbyStore } from '../src/features/lobby/stores/lobby.store'
import { RoomDialogs } from '../src/features/room/components/RoomDialogs'
import { useAppStore } from '../src/stores/app.store'

afterEach(() => {
  useLobbyStore.getState().setDialog(null)
  useAppStore.getState().set({ connected: false, socket: null, nickname: '' })
})

it('quotes the entered code, waits for explicit AI consent and refreshes the amount after cancellation', async () => {
  const terms = { virtualRoom: true, roomId: '5fa4e5c0-5435-4d74-9cb5-7e9a9b1cc2d8', game: 'CHESS', botPractice: false, xuStake: 1250 }
  const emit = vi.fn((event: string, _payload: unknown, ack: (response: unknown) => void) => {
    if (event === 'room:join-terms') ack({ ok: true, result: { ...terms } })
    else ack({ ok: false, error: 'Phòng đã đầy.' })
  })
  useAppStore.getState().set({ connected: true, socket: { emit } as unknown as Socket, account: null, nickname: 'An' })
  useLobbyStore.getState().setDialog({ kind: 'join' })
  render(<MemoryRouter><DialogProvider><RoomDialogs /></DialogProvider></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Mã phòng'), { target: { value: 'k7m4p2' } })
  const enter = screen.getByRole('button', { name: 'Vào phòng' })
  fireEvent.click(enter)
  const first = await screen.findByRole('dialog', { name: 'Xác nhận thao tác' })
  expect(first).toHaveTextContent(/đấu với AI.*K7M4P2.*1\.250 Xu/)
  fireEvent.click(within(first).getByRole('button', { name: 'Hủy' }))
  await waitFor(() => expect(enter).toBeEnabled())
  expect(emit.mock.calls.map(([event]) => event)).toEqual(['room:join-terms'])
  terms.xuStake = 500
  fireEvent.click(enter)
  const second = await screen.findByRole('dialog', { name: 'Xác nhận thao tác' })
  expect(second).toHaveTextContent('500 Xu')
  fireEvent.click(within(second).getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(emit).toHaveBeenCalledWith('room:join', expect.objectContaining({ code: 'K7M4P2', confirmedTerms: terms }), expect.any(Function)))
})
