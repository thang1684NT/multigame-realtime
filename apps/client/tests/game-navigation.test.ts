import { afterEach, expect, it, vi } from 'vitest'
import type { ActiveRoom } from '@multigame/contracts'
import { enterRoom, gameHubPath, rememberRoomOrigin, returnToOrigin, roomOrigin, sameGameHub } from '../src/lib/game-navigation'

afterEach(() => { window.history.replaceState({}, '', '/'); sessionStorage.clear() })
it('recognizes the same ranked hub despite query order and explicit defaults, while keeping different pools and variants separate', () => {
  expect(sameGameHub('/games/chess?mode=ranked', '/games/chess?pool=BLITZ&mode=RANKED')).toBe(true)
  expect(sameGameHub('/games/xiangqi?mode=ranked', '/games/xiangqi?variant=OPEN&mode=ranked')).toBe(true)
  expect(sameGameHub('/games/chess?mode=ranked&pool=RAPID', '/games/chess?mode=ranked&pool=LONG')).toBe(false)
  expect(sameGameHub('/games/xiangqi?mode=ranked&variant=HIDDEN', '/games/xiangqi?mode=ranked&variant=OPEN')).toBe(false)
  expect(gameHubPath({ game: 'CHESS', settings: { mode: 'RANKED', chessPool: 'RAPID' } } as ActiveRoom)).toBe('/games/chess?mode=ranked&pool=RAPID')
})
it('preserves the ranked pool hub across entry and uses the actual previous history entry for Back', () => {
  window.history.replaceState({ idx: 4 }, '', '/games/chess?mode=ranked')
  rememberRoomOrigin('NAV001')
  window.history.replaceState({ idx: 5 }, '', '/rooms/NAV001')
  const navigate = vi.fn()
  returnToOrigin(navigate, roomOrigin('NAV001', '/'))
  expect(navigate).toHaveBeenCalledWith(-1)
})
it('replaces a direct room URL with a useful fallback without leaving the application', () => {
  window.history.replaceState({ idx: 0 }, '', '/rooms/NAV002')
  sessionStorage.setItem('room-origin:NAV002', JSON.stringify({ path: '//external.test' }))
  const navigate = vi.fn()
  returnToOrigin(navigate, roomOrigin('NAV002', '/games/caro'))
  expect(navigate).toHaveBeenCalledWith('/games/caro', { replace: true })
})
it('avoids duplicate room entries and does not remember another room as the return destination', () => {
  const room = { code: 'NAV003', game: 'CHESS', settings: { mode: 'RANKED' } } as ActiveRoom
  window.history.replaceState({ idx: 1 }, '', '/rooms/NAV003')
  const navigate = vi.fn()
  enterRoom(navigate, room)
  expect(navigate).not.toHaveBeenCalled()
  rememberRoomOrigin('NAV004')
  expect(roomOrigin('NAV004', gameHubPath(room))).toEqual({ path: '/games/chess?mode=ranked' })
})
it('uses replacement if the origin is no longer the preceding history entry', () => {
  window.history.replaceState({ idx: 9 }, '', '/rooms/NAV005')
  const navigate = vi.fn()
  returnToOrigin(navigate, { path: '/rooms', index: 2 })
  expect(navigate).toHaveBeenCalledWith('/rooms', { replace: true })
})
