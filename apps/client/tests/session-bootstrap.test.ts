import { describe, expect, it, vi } from 'vitest'
const sockets = vi.hoisted(() => [] as Array<{ connect: ReturnType<typeof vi.fn> }>)
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = { connect: vi.fn() }
    sockets.push(socket)
    return socket
  },
}))
import { createLobbySocket, ensureGuestSession } from '../src/lib/socket'

describe('Guest session bootstrap', () => {
  it('shares concurrent requests and does not reconnect an unmounted StrictMode instance', async () => {
    let complete!: (response: Response) => void
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        })
    )
    try {
      const disposed = new AbortController()
      createLobbySocket(disposed.signal)
      disposed.abort()
      createLobbySocket(new AbortController().signal)
      const session = ensureGuestSession()
      expect(fetch).toHaveBeenCalledTimes(1)
      complete(new Response(JSON.stringify({ id: 'stable-guest', isGuest: true }), { status: 200 }))
      expect(await session).toMatchObject({ id: 'stable-guest' })
      await Promise.resolve()
      expect(sockets[0].connect).not.toHaveBeenCalled()
      expect(sockets[1].connect).toHaveBeenCalledTimes(1)
    } finally {
      fetch.mockRestore()
    }
  })
})
