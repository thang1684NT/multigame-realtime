import { once } from 'node:events'
import { createServer } from 'node:http'
import type { LobbyDelta, LobbySnapshot } from '@multigame/contracts'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { LobbyPublisher } from '../realtime/lobby-publisher.js'

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
describe('Subscriber lobby snapshots and coalesced deltas', () => {
  const clients: Socket[] = []
  let store: LobbyStore, io: Server, publisher: LobbyPublisher, url = ''
  beforeEach(async () => {
    store = new LobbyStore()
    const http = createServer()
    io = new Server(http)
    publisher = new LobbyPublisher(io, store, 200)
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const address = http.address()
    if (!address || typeof address === 'string') throw new Error('Missing local listener')
    url = `http://127.0.0.1:${address.port}`
  })
  afterEach(async () => {
    publisher.stop()
    for (const client of clients.splice(0)) client.disconnect()
    await new Promise<void>(resolve => io.close(() => resolve()))
  })
  async function client() {
    const socket = connect(url, { transports: ['websocket'], reconnection: false })
    clients.push(socket); await once(socket, 'connect'); return socket
  }
  function room(socketId = 'host') {
    const result = store.createRoom({ socketId, nickname: 'Host', name: 'Lobby test', game: 'CARO', visibility: 'PUBLIC' })
    publisher.markChanged(); return result.room
  }
  async function subscribe(socket: Socket) {
    return socket.timeout(2000).emitWithAck('lobby:subscribe', {}) as Promise<LobbySnapshot & { ok: boolean }>
  }

  it('only sends deltas to subscribers and coalesces each room to its latest summary', async () => {
    const watching = await client(), playing = await client()
    const observer: LobbyDelta[] = [], outsider: unknown[] = [], fullLists: unknown[] = []
    watching.on('lobby:delta', value => observer.push(value))
    playing.on('lobby:delta', value => outsider.push(value))
    for (const socket of [watching, playing]) socket.on('lobby:rooms', value => fullLists.push(value))
    expect((await subscribe(watching)).rooms).toEqual([])
    const active = room()
    active.name = 'Latest name'; publisher.markChanged()
    active.name = 'Final name'; publisher.markChanged()
    await pause(275)
    expect(observer).toHaveLength(1)
    expect(observer[0]).toMatchObject({ previousSequence: 0, sequence: 1, removed: [], upsert: [{ code: active.code, name: 'Final name' }] })
    expect(observer[0].coalescedMs).toBeGreaterThanOrEqual(190)
    expect(outsider).toEqual([]); expect(fullLists).toEqual([])
    await watching.timeout(2000).emitWithAck('lobby:unsubscribe', {})
    active.name = 'After unsubscribe'; publisher.markChanged()
    await pause(275)
    expect(observer).toHaveLength(1)
  })

  it('takes a current snapshot during a pending batch and reconnects without ghost rooms', async () => {
    const active = room()
    const socket = await client(), deltas: LobbyDelta[] = []
    socket.on('lobby:delta', value => deltas.push(value))
    const initial = await subscribe(socket)
    expect(initial.sequence).toBe(0)
    expect(initial.rooms.map(value => value.code)).toEqual([active.code])
    active.name = 'Changed after snapshot'; publisher.markChanged()
    await pause(275)
    expect(deltas).toHaveLength(1)
    expect(deltas[0]).toMatchObject({ previousSequence: initial.sequence, upsert: [{ name: 'Changed after snapshot' }] })
    store.leaveRoom('host'); publisher.markChanged()
    await pause(275)
    expect(deltas[1].removed).toEqual([active.code])
    socket.disconnect()
    const reconnected = await client()
    const snapshot = await subscribe(reconnected)
    expect(snapshot.rooms).toEqual([])
    expect(snapshot.sequence).toBe(2)
    expect(snapshot.epoch).toBe(initial.epoch)
  })

  it('does not emit or advance sequence for state changes absent from public summaries', async () => {
    const active = room(), socket = await client()
    const deltas: LobbyDelta[] = []
    socket.on('lobby:delta', value => deltas.push(value))
    await subscribe(socket); await pause(275); deltas.length = 0
    active.actions = [{ actor: 'host', type: 'caro:move', payload: { row: 7, col: 7 }, at: Date.now() }]
    active.version = 42; publisher.markChanged()
    await pause(275)
    expect(deltas).toEqual([])
    expect((await subscribe(socket)).sequence).toBe(1)
  })
})
