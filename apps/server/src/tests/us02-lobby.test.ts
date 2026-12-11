import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LobbyStore,
  type ActiveRoom,
  type PublicRoomSummary
} from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

type AckResponse<T> = ({ ok: true } & T) | { ok: false; error: string }

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: AckResponse<T>) => resolve(res))
    } else {
      socket.emit(event, payload, (res: AckResponse<T>) => resolve(res))
    }
  })
}

describe('US-02 Lobby & Room Join via Socket.IO', () => {
  let store: LobbyStore
  let httpServer: HttpServer
  let io: SocketIOServer
  let url = ''
  let clients: ClientSocket[] = []

  async function connectClient(): Promise<ClientSocket> {
    const client = createClient(url, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false
    })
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
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    }
  })

  it('US-02 AC1: allows joining a non-full waiting room by code and updates the member list for everyone', async () => {
    const host = await connectClient()
    const guest = await connectClient()

    const created = await emitAck<{ room: ActiveRoom }>(host, 'room:create', {
      nickname: '  Khánh Hòa  ',
      name: '  Phòng Caro Tối  ',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const roomCode = created.room.code
    expect(roomCode).toHaveLength(6)

    const hostUpdatedPromise = once(host, 'room:updated') as Promise<[ActiveRoom]>
    const joined = await emitAck<{ room: ActiveRoom }>(guest, 'room:join', {
      nickname: 'Minh Anh',
      code: roomCode.toLowerCase()
    })
    expect(joined.ok).toBe(true)
    if (!joined.ok) return

    expect(joined.room.players.map((player) => player.nickname)).toEqual(['Khánh Hòa', 'Minh Anh'])
    const [broadcastRoom] = await hostUpdatedPromise
    expect(broadcastRoom.players.map((player) => player.nickname)).toEqual([
      'Khánh Hòa',
      'Minh Anh'
    ])

    const lobbyList = await emitAck<{ rooms: PublicRoomSummary[] }>(guest, 'lobby:list')
    expect(lobbyList.ok).toBe(true)
    if (!lobbyList.ok) return
    expect(lobbyList.rooms[0]).toMatchObject({ code: roomCode, playerCount: 2, maxPlayers: 2 })
  })

  it('US-02 AC2: rejects join when room is full or code is expired/invalid and leaves member list unchanged', async () => {
    const host = await connectClient()
    const guest = await connectClient()
    const outsider = await connectClient()

    const created = await emitAck<{ room: ActiveRoom }>(host, 'room:create', {
      nickname: 'Lan Phương',
      name: 'Bàn Đôi Caro',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const code = created.room.code

    await emitAck<{ room: ActiveRoom }>(guest, 'room:join', { nickname: 'Hữu Đạt', code })

    const fullAttempt = await emitAck<{ room: ActiveRoom }>(outsider, 'room:join', {
      nickname: 'Tuấn Kiệt',
      code
    })
    expect(fullAttempt).toEqual({ ok: false, error: 'Phòng đã đầy.' })
    expect(store.getRoom(code)?.players.map((player) => player.nickname)).toEqual([
      'Lan Phương',
      'Hữu Đạt'
    ])

    const unknownAttempt = await emitAck<{ room: ActiveRoom }>(outsider, 'room:join', {
      nickname: 'Tuấn Kiệt',
      code: 'ZZZZZZ'
    })
    expect(unknownAttempt).toEqual({
      ok: false,
      error: 'Mã phòng không tồn tại hoặc đã hết hiệu lực.'
    })
    expect(store.getRoom('ZZZZZZ')).toBeUndefined()

    await emitAck<unknown>(host, 'room:leave')
    await emitAck<unknown>(guest, 'room:leave')

    const expiredAttempt = await emitAck<{ room: ActiveRoom }>(outsider, 'room:join', {
      nickname: 'Tuấn Kiệt',
      code
    })
    expect(expiredAttempt).toEqual({ ok: false, error: 'Mã phòng đã hết hiệu lực.' })
  })
})
