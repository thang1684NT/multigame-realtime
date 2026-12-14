import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { adminBus } from '../infrastructure/messaging/admin.bus.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const namespace = 'escrow-' + randomUUID()
const server = createRealtimeServer(prisma)
let platform: Awaited<ReturnType<typeof installPlatform>>
const users: Array<{ id: string; socket: Socket }> = []
const ack = (index: number, event: string, input: unknown = {}) => users[index].socket.timeout(10000).emitWithAck(event, input)
const stake = (id: string) => prisma.matchStake.findUniqueOrThrow({ where: { id } })
const balances = () => Promise.all(users.map(async user => (await prisma.xuWallet.findUniqueOrThrow({ where: { accountId: user.id } })).balance))

beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing local listener')
  for (let i = 0; i < 3; i++) {
    const username = 'esc' + randomUUID().replaceAll('-', '').slice(0, 13)
    const registration = await request(server.app).post('/api/auth/register').send({
      username, displayName: 'Escrow ' + i, email: username + '@example.test', password: 'Test-only-long-password-87'
    }).expect(200)
    const socket = connect('http://127.0.0.1:' + address.port, {
      transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: registration.headers['set-cookie'][0].split(';')[0] }
    })
    users.push({ id: registration.body.id, socket })
    await once(socket, 'session:ready')
    await prisma.xuWallet.upsert({ where: { accountId: registration.body.id },
      create: { accountId: registration.body.id, balance: 2000 }, update: { balance: 2000 } })
  }
  const [lowId, highId] = users.slice(0, 2).map(user => user.id).sort()
  await prisma.friendship.create({ data: { lowId, highId, requesterId: users[0].id, status: 'ACCEPTED' } })
}, 30000)

afterEach(async () => {
  for (const [index, user] of users.entries()) if (server.store.getSocketRoomCode(user.socket.id!)) await ack(index, 'room:leave')
})

afterAll(async () => {
  for (const user of users) user.socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await prisma.roomEvent.deleteMany({ where: { namespace } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  await prisma.friendship.deleteMany({ where: { requesterId: { in: users.map(user => user.id) } } })
  await prisma.$disconnect()
})

async function table(host = 0, guest?: number) {
  const created = await ack(host, 'room:create', { game: 'CARO', visibility: 'PRIVATE', name: 'Escrow lifecycle', nickname: 'Host', settings: { xuStake: 200 } })
  expect(created.ok).toBe(true)
  const code = created.room.code as string
  if (guest !== undefined) expect(await ack(guest, 'room:join', { code, nickname: 'Guest' })).toMatchObject({ ok: true })
  return server.store.getRoom(code)!
}

describe('Room lifecycle and Xu escrow', () => {
  it('keeps a started stake bound through rejected configuration and a spectator kick, then pays the winner', async () => {
    const room = await table(0, 1), id = room.xuStakeId!, code = room.code
    expect(await ack(2, 'room:join', { code, nickname: 'Viewer', spectator: true })).toMatchObject({ ok: true })
    expect(await ack(2, 'room:xu-cancel', { code })).toMatchObject({ ok: false })
    expect(await ack(0, 'game:start', { code })).toMatchObject({ ok: true })
    const matchId = room.matchId!
    expect(await stake(id)).toMatchObject({ status: 'HELD', matchId })
    expect(await ack(0, 'room:configure', { code, game: 'CHESS', settings: {} })).toMatchObject({ ok: false })
    expect(await ack(0, 'room:moderate', { code, target: users[2].socket.id, action: 'KICK' })).toMatchObject({ ok: true })
    expect(room.spectators).toHaveLength(0)
    expect(room.matchId).toBe(matchId)
    expect(await stake(id)).toMatchObject({ status: 'HELD', matchId })
    expect(await ack(1, 'match:resign', { code })).toMatchObject({ ok: true })
    expect(await stake(id)).toMatchObject({ status: 'SETTLED', winnerId: users[0].id, matchId })
    expect(await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })).toMatchObject({ status: 'FINISHED' })
    const afterGame = await balances()
    expect(await ack(1, 'room:xu-accept', { code, requestId: randomUUID() })).toMatchObject({ ok: true })
    const rematch = room.xuStakeId!
    expect(await stake(rematch)).toMatchObject({ status: 'PENDING', matchId: null })
    expect(await ack(0, 'room:leave')).toMatchObject({ ok: true })
    expect(await stake(rematch)).toMatchObject({ status: 'CANCELLED' })
    expect(await balances()).toEqual(afterGame)
    expect((await stake(id)).status).toBe('SETTLED')
  })

  it('rolls back an unaffordable reconfiguration and refunds each player once on waiting-room departure', async () => {
    const before = await balances(), room = await table(0, 1), id = room.xuStakeId!, code = room.code
    const held = await balances()
    expect(await ack(0, 'room:configure', { code, game: 'CHESS', settings: { xuStake: 20000 } })).toMatchObject({ ok: false })
    expect(room).toMatchObject({ game: 'CARO', xuStakeId: id, xuLocked: true })
    expect(await balances()).toEqual(held)
    expect((await stake(id)).status).toBe('HELD')
    expect(await ack(1, 'room:leave')).toMatchObject({ ok: true })
    expect(room.xuStakeId).toBeUndefined()
    expect(room.xuLocked).toBe(false)
    expect(room.settings?.xuAcceptedBy).toEqual([])
    expect((await stake(id)).status).toBe('CANCELLED')
    expect(await balances()).toEqual(before)
    expect(await ack(2, 'room:join', { code, nickname: 'Replacement' })).toMatchObject({ ok: true })
    const replacement = room.xuStakeId!
    expect(replacement).not.toBe(id)
    await adminBus.publish({ type: 'room:close', code, reason: 'Waiting room cleanup' })
    expect((await stake(replacement)).status).toBe('CANCELLED')
    expect(await balances()).toEqual(before)
    expect(await prisma.xuTransaction.count({ where: { matchStakeId: id, kind: 'STAKE_REFUND' } })).toBe(2)
  })

  it('preserves the previous table, its escrow and the pending invite on host funding failure, then allows retry', async () => {
    const destination = await table(), source = await table(1, 2), sourceStake = source.xuStakeId!
    const invitation = await ack(0, 'room:invite', { code: destination.code, targetId: users[1].id })
    expect(invitation.ok).toBe(true)
    const inviteId = invitation.result.id as string
    const before = await balances(), where = { accountId: users[0].id }
    await prisma.xuWallet.update({ where, data: { balance: 0 } })
    const accept = { inviteId, action: 'ACCEPT' }
    try {
      expect(await ack(1, 'room:invite:respond', accept)).toMatchObject({ ok: false, code: 'INSUFFICIENT_XU' })
      expect((await prisma.roomInvite.findUniqueOrThrow({ where: { id: inviteId } })).status).toBe('PENDING')
      expect(server.store.getSocketRoomCode(users[1].socket.id!)).toBe(source.code)
      expect(server.io.sockets.sockets.get(users[1].socket.id!)!.rooms.has(destination.code)).toBe(false)
      expect(source.players).toHaveLength(2)
      expect(destination.players).toHaveLength(1)
      expect((await stake(sourceStake)).status).toBe('HELD')
      expect((await balances()).slice(1)).toEqual(before.slice(1))
    } finally { await prisma.xuWallet.update({ where, data: { balance: before[0] } }) }
    expect(await ack(1, 'room:invite:respond', accept)).toMatchObject({ ok: true })
    expect((await stake(sourceStake)).status).toBe('CANCELLED')
    expect((await stake(destination.xuStakeId!)).status).toBe('HELD')
    expect(server.store.getSocketRoomCode(users[1].socket.id!)).toBe(destination.code)
    expect((await prisma.roomInvite.findUniqueOrThrow({ where: { id: inviteId } })).status).toBe('ACCEPTED')
  })

  it('releases waiting holds after player eviction and idle expiry, and refunds a kicked active match', async () => {
    const before = await balances(), room = await table(2, 1), id = room.xuStakeId!, code = room.code
    const kick = () => ack(2, 'room:moderate', { code, action: 'KICK', target: users[1].socket.id })
    expect(await kick()).toMatchObject({ ok: true })
    expect((await stake(id)).status).toBe('CANCELLED')
    expect(await balances()).toEqual(before)
    expect(await ack(1, 'room:join', { code, nickname: 'Guest' })).toMatchObject({ ok: true })
    expect(await ack(2, 'game:start', { code })).toMatchObject({ ok: true })
    const active = room.xuStakeId!, matchId = room.matchId!
    expect(await kick()).toMatchObject({ ok: true })
    expect(await stake(active)).toMatchObject({ status: 'REFUNDED', matchId })
    expect(await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })).toMatchObject({ status: 'ABORTED', result: { reason: 'KICKED' } })
    expect(await balances()).toEqual(before)
    expect(await ack(1, 'room:join', { code, nickname: 'Guest' })).toMatchObject({ ok: true })
    const idleStake = room.xuStakeId!
    room.lastActiveAt = Date.now() - 31 * 60000
    await expect.poll(() => server.store.getRoom(code), { timeout: 5000 }).toBeUndefined()
    expect((await stake(idleStake)).status).toBe('CANCELLED')
    expect(await balances()).toEqual(before)
  }, 10000)
})
