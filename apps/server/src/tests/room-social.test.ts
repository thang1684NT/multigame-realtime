import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const key = 'room-social-' + randomUUID(),
  password = 'Room-secret-42'
let server = createRealtimeServer(prisma),
  url = ''
let platform: Awaited<ReturnType<typeof installPlatform>>
const clients: Socket[] = []
type User = { id: string; cookie: string; socket: Socket }
const users: User[] = []
let friendshipId = ''
const ack = (socket: Socket, event: string, input: unknown = {}) =>
  socket.timeout(10000).emitWithAck(event, input)
const http = (user: User) => ({
  get: (path: string) =>
    request(server.app)
      .get('/api' + path)
      .set('Cookie', user.cookie),
  post: (path: string, data: unknown) =>
    request(server.app)
      .post('/api' + path)
      .set('Cookie', user.cookie)
      .send(data),
  patch: (path: string, data: unknown) =>
    request(server.app)
      .patch('/api' + path)
      .set('Cookie', user.cookie)
      .send(data)
})
async function socketFor(cookie: string) {
  const socket = connect(url, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Cookie: cookie }
  })
  clients.push(socket)
  await Promise.race([
    once(socket, 'connect'),
    once(socket, 'connect_error').then(([error]) => {
      throw error
    })
  ])
  return socket
}
async function start() {
  platform = await installPlatform(server.io, server.store, prisma, null, key)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  url = `http://127.0.0.1:${address.port}`
}
async function createRoom(game = 'PICTIONARY', secret?: string) {
  const created = await ack(users[0].socket, 'room:create', {
    name: 'Room security test',
    nickname: 'ignored',
    game,
    visibility: 'PUBLIC',
    ...(secret ? { password: secret } : {})
  })
  expect(created.ok).toBe(true)
  expect(server.store.member(users[0].socket.id!)?.accountId).toBe(users[0].id)
  expect(server.io.sockets.sockets.get(users[0].socket.id!)?.data.session.account.isGuest).toBe(
    false
  )
  expect(server.io.sockets.sockets.get(users[0].socket.id!)?.data.session.account.id).toBe(
    users[0].id
  )
  return created.room.code as string
}
beforeAll(async () => {
  await start()
  for (let i = 0; i < 3; i++) {
    const username = 'rs' + randomUUID().replaceAll('-', '').slice(0, 14)
    const response = await request(server.app)
      .post('/api/auth/register')
      .send({
        username,
        email: username + '@example.test',
        displayName: 'Social ' + i,
        password: 'User-password-long-42'
      })
    expect(response.status).toBe(200)
    const cookie = response.headers['set-cookie'][0].split(';')[0]
    users.push({ id: response.body.id, cookie, socket: await socketFor(cookie) })
  }
  const friend = await http(users[0]).post('/friends', { targetId: users[1].id })
  friendshipId = friend.body.id
  expect(
    (await http(users[1]).patch('/friends/' + friendshipId, { action: 'ACCEPT' })).status
  ).toBe(200)
}, 30000)
beforeEach(async () => {
  for (const user of users) {
    if (user.socket.connected) await ack(user.socket, 'room:leave')
    user.socket.disconnect()
    user.socket = await socketFor(user.cookie)
  }
  await prisma.friendship.update({
    where: { id: friendshipId },
    data: { status: 'ACCEPTED', requesterId: users[0].id }
  })
})
afterAll(async () => {
  for (const client of clients) client.disconnect()
  await platform.stop()
  await new Promise<void>((resolve) => server.io.close(() => resolve()))
  await prisma.runtimeSnapshot.deleteMany({ where: { id: key } })
  await prisma.$disconnect()
})

describe('Room security and complete friend invitations', () => {
  it('enforces passwords and host-only change/remove, never serializes credentials', async () => {
    const [a, b] = users,
      code = await createRoom('PICTIONARY', password)
    expect(
      (await ack(b.socket, 'room:join', { code, nickname: 'ignored', password: 'wrong' })).ok
    ).toBe(false)
    expect((await ack(b.socket, 'room:join', { code, nickname: 'ignored', password })).ok).toBe(
      true
    )
    expect(
      (await ack(b.socket, 'room:security', { code, locked: true, password: 'hijacked' })).ok
    ).toBe(false)
    await ack(b.socket, 'room:leave')
    const changed = await ack(a.socket, 'room:security', { code, password: 'New-room-secret' })
    expect(changed.ok).toBe(true)
    expect(changed.result.hasPassword).toBe(true)
    expect(changed.result).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(changed)).not.toContain('New-room-secret')
    expect((await ack(b.socket, 'room:join', { code, nickname: 'ignored', password })).ok).toBe(
      false
    )
    expect(
      (await ack(b.socket, 'room:join', { code, nickname: 'ignored', password: 'New-room-secret' }))
        .ok
    ).toBe(true)
    await ack(b.socket, 'room:leave')
    expect(
      (await ack(a.socket, 'room:security', { code, password: null })).result.hasPassword
    ).toBe(false)
    expect((await ack(b.socket, 'room:join', { code, nickname: 'ignored' })).ok).toBe(true)
    const publicRooms = await a.socket.timeout(10000).emitWithAck('lobby:list')
    // lobby:list's legacy protocol has no payload; inspect the store DTO as well.
    expect(publicRooms.ok).toBe(true)
    expect(server.store.listPublicRooms().find((room) => room.code === code)?.hasPassword).toBe(
      false
    )
  })
  it('locks during a running game, denies new spectators but restores existing members on reconnect', async () => {
    const [a, b, c] = users,
      code = await createRoom('CHESS', password)
    expect((await ack(b.socket, 'room:join', { code, nickname: 'ignored', password })).ok).toBe(
      true
    )
    for (const user of [a, b]) expect((await ack(user.socket, 'room:xu-accept', { code, requestId: randomUUID() })).ok).toBe(true)
    expect((await ack(a.socket, 'game:start', { code })).ok).toBe(true)
    expect((await ack(a.socket, 'room:security', { code, locked: true })).ok).toBe(true)
    expect(
      (await ack(c.socket, 'room:join', { code, nickname: 'ignored', password, spectator: true }))
        .ok
    ).toBe(false)
    b.socket.disconnect()
    b.socket = await socketFor(b.cookie)
    const restored = await ack(b.socket, 'state:sync')
    expect(restored.result.code).toBe(code)
    expect(restored.result.settings.locked).toBe(true)
    expect(restored.result.chessState).toBeTruthy()
    expect((await ack(a.socket, 'room:security', { code, locked: false })).ok).toBe(true)
    expect(
      (await ack(c.socket, 'room:join', { code, nickname: 'ignored', password, spectator: true }))
        .ok
    ).toBe(true)
  })
  it('lets only the friendship recipient decline/accept and notifies the requester', async () => {
    const [a, , c] = users
    const first = await http(a).post('/friends', { targetId: c.id })
    expect(first.status).toBe(200)
    expect((await http(a).patch('/friends/' + first.body.id, { action: 'DECLINE' })).status).toBe(
      403
    )
    expect((await http(c).patch('/friends/' + first.body.id, { action: 'DECLINE' })).status).toBe(
      200
    )
    const second = await http(a).post('/friends', { targetId: c.id })
    expect((await http(c).patch('/friends/' + second.body.id, { action: 'ACCEPT' })).status).toBe(
      200
    )
    expect(
      (await http(a).get('/notifications')).body.some((item: { text: string }) =>
        item.text.includes('đã chấp nhận')
      )
    ).toBe(true)
  })
  it('delivers one durable invite, requires password/unlocked room and deduplicates accepted retries', async () => {
    const [a, b, c] = users,
      code = await createRoom('PICTIONARY', password)
    const event = once(b.socket, 'notification:new')
    const first = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    expect(first.error).toBeUndefined()
    expect(first.ok).toBe(true)
    expect((await event)[0]).toMatchObject({ kind: 'ROOM_INVITE', inviteId: first.result.id })
    expect((await ack(a.socket, 'room:invite', { code, targetId: b.id })).result.id).toBe(
      first.result.id
    )
    expect(await prisma.roomInvite.count({ where: { id: first.result.id } })).toBe(1)
    const inbox = await http(b).get('/room-invites')
    expect(inbox.body.find((item: { id: string }) => item.id === first.result.id)).toMatchObject({
      hasPassword: true,
      available: true,
      status: 'PENDING'
    })
    const accept = { inviteId: first.result.id, action: 'ACCEPT', password }
    expect((await ack(c.socket, 'room:invite:respond', accept)).code).toBe('INVITE_NOT_FOUND')
    await ack(a.socket, 'room:security', { code, locked: true })
    expect((await ack(b.socket, 'room:invite:respond', accept)).ok).toBe(false)
    await ack(a.socket, 'room:security', { code, locked: false })
    expect((await ack(b.socket, 'room:invite:respond', { ...accept, password: 'wrong' })).ok).toBe(
      false
    )
    expect((await ack(b.socket, 'room:invite:respond', accept)).result.code).toBe(code)
    expect((await ack(b.socket, 'room:invite:respond', accept)).result.code).toBe(code)
    expect(
      server.store.getRoom(code)!.players.filter((player) => player.accountId === b.id)
    ).toHaveLength(1)
    expect(
      (await prisma.roomInvite.findUniqueOrThrow({ where: { id: first.result.id } })).status
    ).toBe('ACCEPTED')
  })
  it('handles decline/expiry and revokes pending invitations when a friendship is blocked', async () => {
    const [a, b] = users,
      code = await createRoom()
    const invite = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    expect(invite.error).toBeUndefined()
    const decline = { inviteId: invite.result.id, action: 'DECLINE' }
    expect((await ack(b.socket, 'room:invite:respond', decline)).ok).toBe(true)
    expect((await ack(b.socket, 'room:invite:respond', decline)).ok).toBe(true)
    const renewed = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    await prisma.roomInvite.update({
      where: { id: renewed.result.id },
      data: { expiresAt: new Date(Date.now() - 1) }
    })
    expect(
      (
        await ack(b.socket, 'room:invite:respond', {
          inviteId: renewed.result.id,
          action: 'ACCEPT'
        })
      ).code
    ).toBe('INVITE_EXPIRED')
    const pending = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    expect((await http(b).patch('/friends/' + friendshipId, { action: 'BLOCK' })).status).toBe(200)
    expect(
      (await prisma.roomInvite.findUniqueOrThrow({ where: { id: pending.result.id } })).status
    ).toBe('CANCELLED')
    expect((await ack(a.socket, 'room:invite', { code, targetId: b.id })).ok).toBe(false)
    expect(
      (await ack(b.socket, 'room:join', { code, nickname: 'ignored', spectator: true })).code
    ).toBe('ROOM_BLOCKED')
    expect((await http(a).patch('/friends/' + friendshipId, { action: 'ACCEPT' })).status).toBe(403)
  })
  it('rejects full rooms, departed inviters and closed room IDs without consuming a usable invite', async () => {
    const [a, b, c] = users,
      code = await createRoom('CARO')
    const invite = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    expect(invite.error).toBeUndefined()
    await ack(c.socket, 'room:join', { code, nickname: 'ignored' })
    expect(
      (await ack(b.socket, 'room:invite:respond', { inviteId: invite.result.id, action: 'ACCEPT' }))
        .ok
    ).toBe(false)
    expect(
      (await prisma.roomInvite.findUniqueOrThrow({ where: { id: invite.result.id } })).status
    ).toBe('PENDING')
    await ack(a.socket, 'room:leave')
    expect(
      (await ack(b.socket, 'room:invite:respond', { inviteId: invite.result.id, action: 'ACCEPT' }))
        .code
    ).toBe('INVITER_LEFT')
    await ack(c.socket, 'room:leave')
    expect(
      (await ack(b.socket, 'room:invite:respond', { inviteId: invite.result.id, action: 'ACCEPT' }))
        .code
    ).toBe('ROOM_UNAVAILABLE')
  })
  it('rate-limits password attempts', async () => {
    const code = await createRoom('PICTIONARY', password)
    let last: { ok: boolean; error: string } | undefined
    for (let i = 0; i < 9; i++)
      last = await ack(users[2].socket, 'room:join', {
        code,
        nickname: 'ignored',
        password: 'wrong'
      })
    expect(last).toMatchObject({ ok: false })
    expect(last?.error).toContain('quá nhanh')
  })
  it('persists room locks/passwords and pending invitations across backend restart', async () => {
    const [a, b] = users,
      code = await createRoom('CARO', password)
    const invite = await ack(a.socket, 'room:invite', { code, targetId: b.id })
    await ack(a.socket, 'room:security', { code, locked: true })
    await platform.capture()
    await platform.stop()
    await new Promise<void>((resolve) => server.io.close(() => resolve()))
    server = createRealtimeServer(prisma)
    await start()
    for (const user of users) user.socket = await socketFor(user.cookie)
    const list = await http(b).get('/room-invites')
    expect(list.body.find((row: { id: string }) => row.id === invite.result.id)).toMatchObject({
      available: true,
      locked: true,
      hasPassword: true
    })
    await ack(a.socket, 'room:security', { code, locked: false })
    expect(
      (
        await ack(b.socket, 'room:invite:respond', {
          inviteId: invite.result.id,
          action: 'ACCEPT',
          password
        })
      ).ok
    ).toBe(true)
  }, 20000)
})
