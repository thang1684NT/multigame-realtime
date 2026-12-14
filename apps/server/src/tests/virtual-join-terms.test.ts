import { once } from 'node:events'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { io as connect } from 'socket.io-client'
import { expect, it } from 'vitest'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

it('requires current AI terms for a new player seat and exempts spectators and repeat joins', async () => {
  const store = new LobbyStore()
  const { room } = store.createRoom({ socketId: 'bot', nickname: 'Máy', name: 'Bàn cờ',
    game: 'CHESS', visibility: 'PUBLIC', settings: { botPractice: true } })
  room.virtualRoom = true
  room.players[0].isBot = true
  const http = createServer(), io = new Server(http)
  registerLobbyHandlers(io, store)
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const address = http.address()
  if (!address || typeof address === 'string') throw new Error('Missing local listener')
  const url = `http://127.0.0.1:${address.port}`
  const player = connect(url, { transports: ['websocket'], reconnection: false })
  const viewer = connect(url, { transports: ['websocket'], reconnection: false })
  const code = room.code.toLowerCase(), input = { code, nickname: 'Người chơi' }
  const quote = () => player.timeout(3000).emitWithAck('room:join-terms', { code })
  const join = (confirmedTerms?: unknown) => player.timeout(3000).emitWithAck('room:join', { ...input, confirmedTerms })
  try {
    await Promise.all([player, viewer].map(client => new Promise<void>(resolve => client.once('connect', () => resolve()))))
    expect(store.listPublicRooms()[0]).toMatchObject({ virtualRoom: true, botPractice: true })
    expect(await join()).toMatchObject({ ok: false, code: 'AI_CONFIRMATION_REQUIRED' })
    const free = (await quote()).result
    expect(free).toMatchObject({ virtualRoom: true, roomId: room.id, xuStake: 0, botPractice: true })
    Object.assign(room.settings!, { botPractice: false, xuStake: 500 })
    expect(await join(free)).toMatchObject({ ok: false, code: 'AI_CONFIRMATION_REQUIRED' })
    const paid = (await quote()).result
    expect(paid).toMatchObject({ xuStake: 500, botPractice: false })
    room.settings!.xuStake = 1000
    expect(await join(paid)).toMatchObject({ ok: false, code: 'AI_CONFIRMATION_REQUIRED' })
    expect(room.players).toHaveLength(1)
    expect(store.getSocketRoomCode(player.id!)).toBeUndefined()
    const current = (await quote()).result
    expect(await viewer.timeout(3000).emitWithAck('room:join', { code, nickname: 'Khán giả', spectator: true })).toMatchObject({ ok: true })
    expect(await join(current)).toMatchObject({ ok: true })
    expect(await quote()).toEqual({ ok: true, result: null })
    expect(await join()).toMatchObject({ ok: true })
    expect(room.players).toHaveLength(2)
  } finally {
    player.disconnect()
    viewer.disconnect()
    await new Promise<void>(resolve => io.close(() => resolve()))
  }
})
