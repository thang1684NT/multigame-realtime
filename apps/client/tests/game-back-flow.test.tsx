import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import type { ActiveRoom } from '@multigame/contracts'
import { GameBackButton, useGameNavigationTrail } from '../src/components/common/GameBackButton'
import { useAppStore } from '../src/stores/app.store'

function Navigation() {
  useGameNavigationTrail()
  const location = useLocation()
  return <><GameBackButton roomCode={location.pathname.startsWith('/rooms/') ? location.pathname.split('/')[2] : undefined} /><Link to="/history">Lịch sử trận</Link><output data-testid="path">{location.pathname + location.search}</output></>
}

afterEach(() => { cleanup(); useAppStore.setState({ room: null }); sessionStorage.clear() })

it('returns from account history to the exact casual clock selection', async () => {
  const origin = '/games/chess?clock=CUSTOM&minutes=7&increment=3&turn=45'
  window.history.replaceState({ idx: 0, key: 'casual-clock-origin' }, '', origin)
  render(<BrowserRouter><Navigation /></BrowserRouter>)
  fireEvent.click(screen.getByRole('link', { name: 'Lịch sử trận' }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/history'))
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe(origin))
})

it('can return from account history to the room without looping through its hub', async () => {
  const room = { code: 'HISTORYROOM', game: 'XIANGQI', settings: { mode: 'CASUAL', xiangqiVariant: 'HIDDEN' } } as ActiveRoom
  useAppStore.setState({ room })
  window.history.replaceState({ idx: 0, key: 'room-history-origin' }, '', '/rooms/' + room.code)
  render(<BrowserRouter><Navigation /></BrowserRouter>)
  fireEvent.click(screen.getByRole('link', { name: 'Lịch sử trận' }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/history'))
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/rooms/' + room.code))
})
