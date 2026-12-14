import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LobbyStore,
  type ActiveRoom,
  type ChatMessage
} from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

type AckResponse<T> = ({ ok: true } & T) | { ok: false; error: string }

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: AckResponse<T>) => resolve(res))
  })
}

describe('US-06 In-Room Chat via Socket.IO', () => {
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

  it('US-06 AC1: delivers trimmed message content and sender nickname to all members in the same room', async () => {
    const playerA1 = await connectClient()
    const playerA2 = await connectClient()

    const createdA = await emitAck<{ room: ActiveRoom }>(playerA1, 'room:create', {
      nickname: 'Khánh Hòa',
      name: 'Phòng A',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    expect(createdA.ok).toBe(true)
    if (!createdA.ok) return
    const codeA = createdA.room.code

    await emitAck<{ room: ActiveRoom }>(playerA2, 'room:join', {
      nickname: 'Minh Anh',
      code: codeA
    })

    const recvA1 = once(playerA1, 'chat:message') as Promise<[ChatMessage]>
    const recvA2 = once(playerA2, 'chat:message') as Promise<[ChatMessage]>

    const sent = await emitAck<{ message: ChatMessage }>(playerA1, 'chat:send', {
      code: codeA,
      text: '  Sẵn sàng làm ván Caro nhé!  '
    })
    expect(sent.ok).toBe(true)

    const [[msgAtA1], [msgAtA2]] = await Promise.all([recvA1, recvA2])
    expect(msgAtA1).toMatchObject({
      nickname: 'Khánh Hòa',
      text: 'Sẵn sàng làm ván Caro nhé!'
    })
    expect(msgAtA2).toEqual(msgAtA1)
  })

  it('US-06 AC2: rejects messages targeting another room or containing only whitespace while keeping target room unchanged', async () => {
    const playerA1 = await connectClient()
    const playerB1 = await connectClient()

    const createdA = await emitAck<{ room: ActiveRoom }>(playerA1, 'room:create', {
      nickname: 'Khánh Hòa',
      name: 'Phòng A',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    const createdB = await emitAck<{ room: ActiveRoom }>(playerB1, 'room:create', {
      nickname: 'Bảo Ngọc',
      name: 'Phòng B',
      game: 'PICTIONARY',
      visibility: 'PUBLIC'
    })
    expect(createdA.ok && createdB.ok).toBe(true)
    if (!createdA.ok || !createdB.ok) return

    let leakedToRoomB = false
    playerB1.on('chat:message', () => {
      leakedToRoomB = true
    })

    const crossRoom = await emitAck<{ message: ChatMessage }>(playerA1, 'chat:send', {
      code: createdB.room.code,
      text: 'Tin nhắn gửi nhầm sang phòng B'
    })
    expect(crossRoom).toEqual({ ok: false, error: 'Bạn không thuộc phòng này.' })
    expect(store.getRoom(createdB.room.code)?.messages).toEqual([])
    expect(leakedToRoomB).toBe(false)

    const blankAttempt = await emitAck<{ message: ChatMessage }>(playerA1, 'chat:send', {
      code: createdA.room.code,
      text: '   \t\n  '
    })
    expect(blankAttempt).toEqual({ ok: false, error: 'Tin nhắn không được để trống.' })
    expect(store.getRoom(createdA.room.code)?.messages).toEqual([])
  })
})
