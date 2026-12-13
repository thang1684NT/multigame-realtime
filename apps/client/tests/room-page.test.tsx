import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomChat from '../src/features/chat/components/RoomChat'
import { RoomDialogs } from '../src/features/room/components/RoomDialogs'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { useAppStore } from '../src/stores/app.store'
import { useLobbyStore } from '../src/features/lobby/stores/lobby.store'
import type { ActiveRoom } from '@multigame/contracts'
afterEach(() => { useLobbyStore.getState().setDialog(null); vi.restoreAllMocks() })
const sampleRoom: ActiveRoom = { code: 'K7M4P2', name: 'Phòng thử', game: 'CARO', visibility: 'PUBLIC', status: 'WAITING', maxPlayers: 2, hostSocketId: 's1', players: [{socketId: 's1', nickname: 'An', joinedAt: new Date().toISOString()}], messages: [], caroState: null, pictionaryState: null, createdAt: new Date().toISOString() }
describe('Join dialog password field', () => {
  it('hides the password tick and field for a normal room', () => {
    useAppStore.getState().set({ account: null, nickname: 'An' })
    useLobbyStore.getState().setDialog({ kind: 'join', code: 'ABC123' })
    render(<MemoryRouter><DialogProvider><RoomDialogs /></DialogProvider></MemoryRouter>)
    expect(screen.queryByText('Phòng có mật khẩu')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Mật khẩu phòng')).not.toBeInTheDocument()
  })
  it('shows the password field directly for a password room', () => {
    useAppStore.getState().set({ account: null, nickname: 'An' })
    useLobbyStore.getState().setDialog({ kind: 'join', code: 'ABC123', password: true })
    render(<MemoryRouter><DialogProvider><RoomDialogs /></DialogProvider></MemoryRouter>)
    expect(screen.getByLabelText('Mật khẩu phòng')).toBeInTheDocument()
    expect(screen.queryByText('Phòng có mật khẩu')).not.toBeInTheDocument()
  })
})
describe('New room and chat form validation', () => {
 it('rejects a whitespace room name inline and sends no create command', async () => {
  const emit = vi.fn(); useAppStore.getState().set({socket: { emit } as unknown as Socket, connected: true, account: null, nickname: 'An'})
  useLobbyStore.getState().setDialog({kind:'create',game:'CARO'})
  render(<MemoryRouter><DialogProvider><RoomDialogs /></DialogProvider></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Tên phòng'),{target:{value:'    '}})
  fireEvent.submit(screen.getByLabelText('Tên phòng').closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent('Nhập tên phòng từ 1–80 ký tự.')
  expect(emit).not.toHaveBeenCalled()
 })
 it('rejects whitespace chat without emitting chat:send', async () => {
  const emit = vi.fn(), socket={emit,on:vi.fn(),off:vi.fn()} as unknown as Socket
  render(<DialogProvider><RoomChat socket={socket} room={sampleRoom} currentSocketId="s1" /></DialogProvider>)
  fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'),{target:{value:'   '}})
  fireEvent.click(screen.getByRole('button',{name:'Gửi'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tin nhắn không được để trống.')
  expect(emit).not.toHaveBeenCalled()
 })
})
