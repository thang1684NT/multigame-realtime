import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LobbyStore, serializeRoomForSocket, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'
import type { UnoPublicState } from '@multigame/contracts/uno'

type AckResponse<T> = ({ ok: true } & T) | { ok: false; error: string }

function emitAck<T>(socket: ClientSocket, event: string, payload?: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not acknowledge "${event}"`)), 2000)
    const done = (res: AckResponse<T>) => {
      clearTimeout(timer)
      resolve(res)
    }
    if (payload === undefined) socket.emit(event, done)
    else socket.emit(event, payload, done)
  })
}

describe('UNO socket gameplay', () => {
  let store: LobbyStore
  let httpServer: HttpServer
  let io: SocketIOServer
  let url = ''
  let clients: ClientSocket[] = []

  async function connectClient(): Promise<ClientSocket> {
    const client = createClient(url, { transports: ['websocket'], forceNew: true, reconnection: false })
    await once(client, 'connect')
    clients.push(client)
    return client
  }

  beforeEach(async () => {
    store = new LobbyStore()
    httpServer = createServer()
    io = new SocketIOServer(httpServer, { serveClient: false })
    registerLobbyHandlers(io, store)
    httpServer.listen(0, '127.0.0.1')
    await once(httpServer, 'listening')
    const address = httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Invalid server address')
    url = `http://127.0.0.1:${address.port}`
    clients = []
  })

  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => io.close(() => resolve()))
    if (httpServer.listening) await new Promise<void>((resolve) => httpServer.close(() => resolve()))
  })

  it('deals per-player hidden hands, accepts turn actions and rejects off-turn play', async () => {
    const host = await connectClient()
    const guest = await connectClient()
    const spectator = await connectClient()

    const created = await emitAck<{ room: ActiveRoom }>(host, 'room:create', {
      nickname: 'Chủ phòng', name: 'Phòng MỘT!', game: 'UNO', visibility: 'PRIVATE'
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const code = created.room.code
    await emitAck(guest, 'room:join', { nickname: 'Khách', code })
    await emitAck(spectator, 'room:join', { nickname: 'Người xem', code, spectator: true })

    const started = await emitAck<{ unoState?: UnoPublicState }>(host, 'game:start', { code })
    expect(started.ok).toBe(true)
    if (!started.ok) return
    expect(started.unoState?.hand).toHaveLength(7)

    const room = store.getRoom(code)!
    expect(room.maxPlayers).toBe(6)
    // Each viewer only receives their own hand.
    const hostView = serializeRoomForSocket(room, host.id)
    const guestView = serializeRoomForSocket(room, guest.id)
    const spectatorView = serializeRoomForSocket(room, spectator.id)
    expect(hostView.unoState?.hand).toHaveLength(7)
    expect(guestView.unoState?.hand).toHaveLength(7)
    expect(spectatorView.unoState?.hand).toHaveLength(0)
    const guestSerialized = JSON.stringify(guestView.unoState)
    for (const hidden of room.unoState!.hands[host.id] ?? []) expect(guestSerialized).not.toContain(`"id":"${hidden.id}"`)
    expect(guestView.unoState?.seats.find((seat) => seat.socketId === host.id)?.cardCount).toBe(7)

    // Skip the countdown deterministically on the server-owned state.
    room.unoState!.startsAt = 0
    const currentId = room.unoState!.order[room.unoState!.currentIndex]
    const currentSocket = currentId === host.id ? host : guest
    const otherSocket = currentId === host.id ? guest : host

    const offTurn = await emitAck(otherSocket, 'uno:action', { code, action: { type: 'draw' } })
    expect(offTurn.ok).toBe(false)

    const drawn = await emitAck<{ unoState: UnoPublicState }>(currentSocket, 'uno:action', { code, action: { type: 'draw' } })
    expect(drawn.ok).toBe(true)
    if (drawn.ok) {
      expect(drawn.unoState.hand).toHaveLength(8)
      expect(drawn.unoState.drawnCardId).toBeTruthy()
    }

    const passed = await emitAck(currentSocket, 'uno:action', { code, action: { type: 'pass' } })
    expect(passed.ok).toBe(true)
    expect(room.unoState!.order[room.unoState!.currentIndex]).not.toBe(currentId)
  })

  it('rejects starting UNO with a single player', async () => {
    const host = await connectClient()
    const created = await emitAck<{ room: ActiveRoom }>(host, 'room:create', {
      nickname: 'Một mình', name: 'Phòng trống', game: 'UNO', visibility: 'PRIVATE'
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const started = await emitAck(host, 'game:start', { code: created.room.code })
    expect(started.ok).toBe(false)
  })
})
