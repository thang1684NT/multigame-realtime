import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { LobbyStore, serializeRoomForSocket } from '../modules/rooms/services/room.service.js'

describe('MỘT! · room transactions', () => {
  const namespace = 'uno-' + randomUUID()
  const server = createRealtimeServer(prisma)
  let platform: Awaited<ReturnType<typeof installPlatform>>
  const players: Array<{ id: string; socket: Socket }> = []
  const send = (i: number, event: string, data: unknown = {}) => players[i].socket.timeout(5000).emitWithAck(event, data)
  const balances = () => Promise.all(players.map(async ({ id }) => (await prisma.xuWallet.findUniqueOrThrow({ where: { accountId: id } })).balance))
  const stake = (id: string) => prisma.matchStake.findUniqueOrThrow({ where: { id } })

  beforeAll(async () => {
    platform = await installPlatform(server.io, server.store, prisma, null, namespace)
    server.httpServer.listen(0, '127.0.0.1')
    await once(server.httpServer, 'listening')
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing test listener')
    for (let i = 0; i < 3; i++) {
      const username = 'mot' + randomUUID().replaceAll('-', '').slice(0, 12)
      const registration = await request(server.app).post('/api/auth/register').send({
        username, displayName: `Bàn ${i}`, email: username + '@example.test', password: randomUUID()
      }).expect(200)
      const id = registration.body.id as string
      const socket = connect(`http://127.0.0.1:${address.port}`, {
        transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: registration.headers['set-cookie'][0].split(';')[0] }
      })
      players.push({ id, socket })
      await new Promise<void>(resolve => socket.once('session:ready', () => resolve()))
      await prisma.xuWallet.upsert({ where: { accountId: id }, create: { accountId: id, balance: 2000 }, update: { balance: 2000 } })
    }
  }, 30000)

  afterEach(async () => {
    for (const [i, player] of players.entries()) if (server.store.getSocketRoomCode(player.socket.id!)) await send(i, 'room:leave')
  })
  afterAll(async () => {
    for (const player of players) player.socket.disconnect()
    await platform?.stop()
    await new Promise<void>(resolve => server.io.close(() => resolve()))
    await prisma.roomEvent.deleteMany({ where: { namespace } })
    await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
    await prisma.$disconnect()
  })

  async function duel() {
    const created = await send(0, 'room:create', { game: 'UNO', visibility: 'PUBLIC', nickname: 'Chủ bàn', name: 'MỘT!', settings: { xuStake: 200 } })
    expect(created.ok).toBe(true)
    const code = created.room.code as string
    expect(await send(1, 'room:join', { code, nickname: 'Bạn chơi' })).toMatchObject({ ok: true })
    return server.store.getRoom(code)!
  }

  it('returns the two holds on third admission and settles all original players after successive departures', async () => {
    const before = await balances()
    const room = await duel(), code = room.code, id = room.xuStakeId!
    expect((await stake(id)).status).toBe('HELD')
    expect(await send(2, 'room:join', { code, nickname: 'Người thứ ba' })).toMatchObject({ ok: true })
    expect(await balances()).toEqual(before)
    expect(await stake(id)).toMatchObject({ status: 'CANCELLED', matchId: null })
    expect(server.store.listPublicRooms().find(row => row.code === code)?.xuStake).toBeUndefined()
    expect(await send(0, 'game:start', { code })).toMatchObject({ ok: true })
    const matchId = room.matchId!
    expect(await send(0, 'room:leave')).toMatchObject({ ok: true })
    expect(room.unoState?.status).toBe('PLAYING')
    expect((await prisma.matchRecord.findUnique({ where: { id: matchId } }))?.status).not.toBe('ABORTED')
    expect(await send(1, 'room:leave')).toMatchObject({ ok: true })
    expect(room.unoState?.winnerSocketId).toBe(players[2].socket.id)
    expect(await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })).toMatchObject({ status: 'FINISHED' })
    expect(await prisma.matchParticipant.count({ where: { matchId } })).toBe(3)
    expect(await balances()).toEqual(before)
  })

  it('locks rules during play, deduplicates simultaneous draws and pays a duel forfeit once', async () => {
    const room = await duel(), code = room.code, id = room.xuStakeId!
    expect(await send(0, 'game:start', { code })).toMatchObject({ ok: true })
    const matchId = room.matchId!
    expect(await send(0, 'room:xu-configure', { code, stake: 500 })).toMatchObject({ ok: false })
    expect(await send(1, 'room:ready', { code, ready: true })).toMatchObject({ ok: false })
    expect(await send(0, 'room:moderate', { code, target: players[1].socket.id, action: 'KICK' })).toMatchObject({ ok: false })
    const state = room.unoState!
    const actor = players.findIndex(player => player.socket.id === state.order[state.currentIndex])
    state.startsAt = Date.now() - 1
    const draw = { code, matchId, action: { type: 'draw' }, clientActionId: randomUUID() }
    expect(await send(actor, 'uno:action', { ...draw, matchId: randomUUID(), clientActionId: randomUUID() })).toMatchObject({ ok: false })
    const results = await Promise.all([send(actor, 'uno:action', draw), send(actor, 'uno:action', draw)])
    expect(results[0]).toMatchObject({ ok: true })
    expect(results[1]).toEqual(results[0])
    expect(room.unoState?.hands[players[actor].socket.id!]).toHaveLength(8)
    expect(await send(1, 'room:leave')).toMatchObject({ ok: true })
    expect(await stake(id)).toMatchObject({ status: 'SETTLED', matchId, winnerId: players[0].id })
    expect(await prisma.xuTransaction.count({ where: { matchStakeId: id, kind: 'STAKE_WIN' } })).toBe(1)
  })
})

it('keeps both hands through a reconnect while one seat is offline', () => {
  const store = new LobbyStore()
  const { room } = store.createRoom({ socketId: 'a', game: 'UNO', name: 'MỘT!', nickname: 'An', visibility: 'PRIVATE' })
  store.joinRoom({ socketId: 'b', code: room.code, nickname: 'Bình' })
  store.startGame({ socketId: 'a', code: room.code })
  room.unoState!.startsAt = Date.now() - 1
  const hand = structuredClone(room.unoState!.hands.b)
  room.players[1].connected = false
  store.tickUnoRoom(room)
  expect(room.unoState?.status).toBe('PLAYING')
  store.reconnect('b', 'new')
  expect(serializeRoomForSocket(room, 'new').unoState?.hand).toEqual(hand)
  expect(serializeRoomForSocket(room, 'b').unoState?.hand).toEqual([])
})
