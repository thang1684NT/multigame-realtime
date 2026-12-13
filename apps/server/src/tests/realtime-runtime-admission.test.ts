import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { RoomRuntime } from '../realtime/room-runtime.js'

const namespace = 'admission-' + randomUUID()
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}
afterAll(async () => {
  await prisma.roomEvent.deleteMany({ where: { namespace: { startsWith: namespace } } })
  await prisma.$disconnect()
})
describe('Room runtime bounded admission', () => {
  it('bounds queued actor work and admits requests again after the queue drains', async () => {
    const store = new LobbyStore(), runtime = new RoomRuntime(store, prisma, namespace + '-limit')
    const blocked = deferred(), entered = deferred()
    const first = runtime.run({ codes: [], actorId: 'bounded-actor', event: 'test:held' }, async () => { entered.resolve(); await blocked.promise })
    await entered.promise
    const queued = Array.from({ length: 127 }, () => runtime.run({ codes: [], actorId: 'bounded-actor', event: 'test:queued' }, () => null))
    try {
      await expect(runtime.run({ codes: [], actorId: 'bounded-actor', event: 'test:overflow' }, () => null)).rejects.toMatchObject({ code: 'ROOM_QUEUE_FULL' })
      await expect(runtime.run({ codes: [], actorId: 'independent-actor', event: 'test:independent' }, () => 'ok')).resolves.toBe('ok')
    } finally { blocked.resolve(); await Promise.all([first, ...queued]); await runtime.stop() }
  })

  it('resolves reconnect destinations after the account previous command commits', async () => {
    const store = new LobbyStore(), runtime = new RoomRuntime(store, prisma, namespace + '-resolve')
    const blocked = deferred(), entered = deferred()
    let code = ''
    const creating = runtime.run({ codes: [], actorId: 'same-account', event: 'test:create' }, async () => {
      const room = store.createRoom({ socketId: 'old-socket', nickname: 'Resolve member', name: 'Resolve membership', game: 'CARO', visibility: 'PRIVATE' }).room
      code = room.code; entered.resolve(); await blocked.promise
    })
    await entered.promise
    expect(store.getSocketRoomCode('old-socket')).toBeUndefined()
    const reconnecting = runtime.run({ codes: [], actorId: 'same-account', event: 'test:reconnect', resolveCodes: () => {
      const committedCode = store.getSocketRoomCode('old-socket')
      return committedCode ? [committedCode] : []
    } }, () => store.reconnect('old-socket', 'new-socket'))
    blocked.resolve(); await creating; await reconnecting
    expect(store.getSocketRoomCode('new-socket')).toBe(code)
    expect(store.getSocketRoomCode('old-socket')).toBeUndefined()
    expect(await prisma.roomEvent.count({ where: { namespace: namespace + '-resolve', roomCode: code } })).toBe(2)
    await runtime.stop()
  })
})
