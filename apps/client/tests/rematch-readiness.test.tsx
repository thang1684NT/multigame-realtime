import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter, useLocation } from 'react-router-dom'
import type { ActiveRoom } from '@multigame/contracts'
import { RematchReadiness } from '../src/features/game/components/RematchReadiness'
import { GameBackButton } from '../src/components/common/GameBackButton'
import { DialogProvider } from '../src/components/ui/DialogProvider'
import { useAppStore } from '../src/stores/app.store'

const room = {
  code: 'BACK001', game: 'CARO', settings: { mode: 'CASUAL' },
  players: [
    { socketId: 'me-socket', nickname: 'thang', ready: true },
    { socketId: 'opp-socket', nickname: 'Hoàng Nam66', ready: false }
  ]
} as unknown as ActiveRoom

afterEach(() => { cleanup(); useAppStore.setState({ room: null, socket: null, connected: false }); sessionStorage.clear() })

describe('RematchReadiness', () => {
  it('shows both players with a prominent ready / not-ready state', () => {
    render(<RematchReadiness room={room} selfSocketId="me-socket" />)
    expect(screen.getByText(/thang \(Bạn\)/)).toBeInTheDocument()
    expect(screen.getByText('Hoàng Nam66')).toBeInTheDocument()
    expect(screen.getByText('SẴN SÀNG')).toBeInTheDocument()
    expect(screen.getByText('CHƯA')).toBeInTheDocument()
  })

  it('treats bots as ready', () => {
    const botRoom = { ...room, players: [room.players[0], { socketId: 'bot', nickname: 'Máy', ready: false, isBot: true }] } as unknown as ActiveRoom
    render(<RematchReadiness room={botRoom} selfSocketId="me-socket" />)
    expect(screen.getAllByText('SẴN SÀNG')).toHaveLength(2)
  })
})

function PathOutput() {
  const location = useLocation()
  return <output data-testid="path">{location.pathname + location.search}</output>
}

describe('GameBackButton inside a room', () => {
  it('asks before leaving the room and only leaves on confirm, landing on the game lobby', async () => {
    const emit = vi.fn((_event: string, callback?: (res: unknown) => void) => callback?.({ ok: true }))
    useAppStore.setState({ room, connected: true, socket: { id: 'me-socket', connected: true, emit } as never })
    window.history.replaceState({ idx: 0 }, '', '/rooms/BACK001')
    render(
      <BrowserRouter>
        <DialogProvider>
          <GameBackButton roomCode="BACK001" />
          <PathOutput />
        </DialogProvider>
      </BrowserRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    expect(await screen.findByText('Bạn muốn rời phòng chơi?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await waitFor(() => expect(screen.queryByText('Bạn muốn rời phòng chơi?')).not.toBeInTheDocument())
    expect(useAppStore.getState().room?.code).toBe('BACK001')
    expect(emit).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận' }))
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/games/caro'))
    expect(emit).toHaveBeenCalledWith('room:leave', expect.any(Function))
    expect(useAppStore.getState().room).toBeNull()
  })
})
