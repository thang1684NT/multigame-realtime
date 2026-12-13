import type { LobbyDelta, LobbySnapshot, PublicRoomSummary } from '@multigame/contracts'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const harness = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => void>()
  const socket = { connected: false, on: vi.fn((event: string, callback: (...args: unknown[]) => void) => handlers.set(event, callback)),
    emit: vi.fn(), disconnect: vi.fn(), removeAllListeners: vi.fn() }
  return { socket, handlers, command: vi.fn() }
})
vi.mock('../src/lib/socket', () => ({ createLobbySocket: () => harness.socket, ensureGuestSession: vi.fn(), lobbyClient: { command: harness.command } }))
vi.mock('../src/services/api', () => ({ platformApi: vi.fn() }))
import { SocketProvider } from '../src/app/providers/SocketProvider'
import { useAppStore } from '../src/stores/app.store'

const room = (code: string) => ({ code, name: code, createdAt: '2026-12-13T00:00:00.000Z' }) as PublicRoomSummary
const snapshot = (rooms: PublicRoomSummary[], sequence = 0): LobbySnapshot => ({ epoch: 'server', sequence, serverTime: 1, rooms })
const delta = (sequence: number): LobbyDelta => ({ epoch: 'server', previousSequence: sequence - 1, sequence, serverTime: 2, coalescedMs: 250, upsert: [], removed: [] })
function emit(event: string, payload?: unknown) { act(() => { harness.handlers.get(event)?.(payload) }) }
function renderProvider(path = '/') {
  render(<MemoryRouter initialEntries={[path]}><SocketProvider>
    <Link to="/rooms/ABC123">Game room</Link><Link to="/games/chess">Chess lobby</Link>
  </SocketProvider></MemoryRouter>)
}
beforeEach(() => {
  harness.handlers.clear(); harness.socket.connected = false
  harness.socket.emit.mockClear(); harness.socket.disconnect.mockClear()
  harness.command.mockResolvedValue(null)
  useAppStore.setState({ socket: null, room: null, rooms: [], connected: false })
})

describe('Lobby subscription lifecycle in SocketProvider', () => {
  it('resubscribes after reconnect and leaves the channel while viewing a game room', () => {
    renderProvider()
    harness.socket.connected = true; emit('connect')
    expect(harness.socket.emit).toHaveBeenCalledWith('lobby:subscribe', {})
    emit('lobby:snapshot', snapshot([room('old')]))
    expect(useAppStore.getState().rooms).toEqual([room('old')])
    fireEvent.click(screen.getByRole('link', { name: 'Game room' }))
    expect(harness.socket.emit).toHaveBeenCalledWith('lobby:unsubscribe', {})
    emit('lobby:snapshot', snapshot([room('wrong')], 1))
    expect(useAppStore.getState().rooms).toEqual([room('old')])
    harness.socket.emit.mockClear()
    emit('disconnect'); emit('connect')
    expect(harness.socket.emit).not.toHaveBeenCalledWith('lobby:subscribe', {})
    fireEvent.click(screen.getByRole('link', { name: 'Chess lobby' }))
    expect(harness.socket.emit).toHaveBeenCalledWith('lobby:subscribe', {})
    emit('lobby:snapshot', snapshot([room('fresh')], 4))
    expect(useAppStore.getState().rooms).toEqual([room('fresh')])
    harness.socket.emit.mockClear()
    emit('disconnect'); emit('connect')
    expect(harness.socket.emit).toHaveBeenCalledTimes(1)
    expect(harness.socket.emit).toHaveBeenCalledWith('lobby:subscribe', {})
  })

  it('requests one resnapshot after a missing delta instead of accepting later partial state', () => {
    renderProvider('/games/chess')
    harness.socket.connected = true; emit('connect')
    emit('lobby:snapshot', snapshot([room('old')]))
    harness.socket.emit.mockClear()
    emit('lobby:delta', delta(2)); emit('lobby:delta', delta(3))
    expect(harness.socket.emit).toHaveBeenCalledTimes(1)
    expect(harness.socket.emit).toHaveBeenCalledWith('lobby:subscribe', {})
    emit('lobby:snapshot', snapshot([room('current')], 3))
    expect(useAppStore.getState().rooms).toEqual([room('current')])
    emit('lobby:delta', { ...delta(4), removed: ['current'], upsert: [room('new')] })
    expect(useAppStore.getState().rooms).toEqual([room('new')])
  })
})
