import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io, type Socket } from 'socket.io-client'
import request from 'supertest'
import { expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'
import { leaveMeo, meoDeadline, meoView, playMeo, startMeo, tickMeo } from '../game-engines/meono/meono.engine.js'
import type { Kind } from '../game-engines/meono/upstream/engine.js'

const seats = Array.from({ length: 5 }, (_, i) => ({ socketId: `p${i}`, nickname: `Mèo ${i}`, joinedAt: '', isBot: true, difficulty: 'hard' as const }))

it.each([2, 3, 4, 5])('Mèo Nổ · plays 25 complete %i-seat tables with timers and bot decisions', count => {
  for (let round = 0; round < 25; round++) {
    const g = startMeo(seats.slice(0, count), 1000)
    expect(g.core.players.every(p => p.hand.length === 8 && p.hand.filter(c => c.kind === 'defuse').length === 1)).toBe(true)
    for (let step = 0; step < 500 && g.core.phase.t !== 'over'; step++) {
      if (round % 3 === 0 && step === 5) leaveMeo(g, 'p1', meoDeadline(g))
      else tickMeo(g, meoDeadline(g))
    }
    expect(g.core.phase.t).toBe('over')
    expect(g.eliminated.length).toBe(count - 1)
    expect(meoView(g, '').hand).toEqual([])
  }
})

it('Mèo Nổ · resolves a counter, private peek, bomb placement and AFK without leaking choices', () => {
  const g = startMeo(seats.slice(0, 3).map(p => ({ ...p, isBot: false })), 1000)
  const take = (kind: Kind) => {
    const source = [g.core.deck, ...g.core.players.map(p => p.hand)].find(list => list.some(c => c.kind === kind))!
    return source.splice(source.findIndex(c => c.kind === kind), 1)[0]
  }
  const peek = take('see-the-future'), first = take('nope'), second = take('nope')
  g.core.players[0].hand.push(peek, second)
  g.core.players[1].hand.push(first)
  g.core.deck.unshift(take('exploding-kitten'))
  playMeo(g, 'p0', { t: 'play', cards: [peek.id] }, 1001)
  playMeo(g, 'p1', { t: 'nope', card: first.id, id: 0 }, 1002)
  expect(() => playMeo(g, 'p0', { t: 'nope', card: second.id, id: 0 }, 1003)).toThrow()
  playMeo(g, 'p0', { t: 'nope', card: second.id, id: 1 }, 1004)
  tickMeo(g, g.deadline)
  expect(meoView(g, 'p0').peek).toEqual(g.core.deck.slice(0, 3).map(c => c.kind))
  expect(meoView(g, 'p1').peek).toEqual([])
  playMeo(g, 'p0', { t: 'draw' }, 7000)
  expect(g.core.phase.t).toBe('kitten')
  playMeo(g, 'p0', { t: 'defuse', card: g.core.players[0].hand.find(c => c.kind === 'defuse')!.id }, 7001)
  playMeo(g, 'p0', { t: 'place', index: 0 }, 7002)
  expect(JSON.stringify(meoView(g, 'p1'))).not.toContain('"index"')
  expect(meoView(g, '').peek).toEqual([])
  for (let i = 0; i < 30 && g.core.phase.t !== 'over'; i++) tickMeo(g, g.deadline)
  expect(g.core.phase.t).toBe('over')
})

it('Mèo Nổ · real sockets, five seats, spectator, duplicate draw, reconnect and persisted public history', async () => {
  const namespace = 'meo-' + randomUUID()
  const server = createRealtimeServer(prisma)
  const platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  const clients: Socket[] = []
  const cookies: string[] = []
  const send = (n: number, event: string, body: unknown = {}) => clients[n].timeout(5000).emitWithAck(event, body)
  try {
    server.httpServer.listen(0, '127.0.0.1')
    await once(server.httpServer, 'listening')
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing listener')
    const open = async (i: number) => {
      clients[i] = io(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookies[i] } })
      await once(clients[i], 'session:ready')
    }
    for (let i = 0; i < 6; i++) {
      const login = await request(server.app).post('/api/auth/guest').send({}).expect(200)
      cookies.push(login.headers['set-cookie'][0].split(';')[0])
      await open(i)
    }
    const create = { game: 'MEONO', nickname: 'Chủ mèo', name: 'Bàn mèo', visibility: 'PUBLIC' }
    expect((await send(0, 'room:create', { ...create, settings: { mode: 'RANKED' } })).ok).toBe(false)
    expect((await send(0, 'room:create', { ...create, settings: { xuStake: 500 } })).ok).toBe(false)
    const { code } = (await send(0, 'room:create', create)).room
    for (let i = 1; i <= 5; i++) expect((await send(i, 'room:join', { code, nickname: `Mèo ${i}` })).ok).toBe(i < 5)
    expect((await send(5, 'room:join', { code, nickname: 'Khán giả', spectator: true })).ok).toBe(true)
    expect((await send(0, 'game:start', { code })).ok).toBe(true)
    const room = server.store.getRoom(code)!
    const matchId = room.matchId!
    const sync = async (i: number) => (await send(i, 'state:sync')).result.meoState
    const hand = (await sync(1)).hand
    expect(hand).toHaveLength(8)
    expect(await sync(5)).toMatchObject({ me: null, hand: [], peek: [] })
    expect(JSON.stringify(await sync(5))).not.toMatch(/"(core|memory|rng|discard|box)"/)
    room.meoState!.startsAt = Date.now() - 1
    const move = { code, matchId, revision: 0, clientActionId: randomUUID(), action: { t: 'draw' } }
    expect((await send(5, 'meono:action', move)).ok).toBe(false)
    expect((await send(1, 'meono:action', move)).ok).toBe(false)
    const pair = await Promise.all([send(0, 'meono:action', move), send(0, 'meono:action', move)])
    expect(pair[0]).toMatchObject({ ok: true })
    expect(pair[1]).toEqual(pair[0])
    expect((await sync(0)).revision).toBe(1)
    clients[1].disconnect()
    await open(1)
    expect((await sync(1)).hand).toEqual(hand)
    for (let i = 0; i < 4; i++) expect((await send(i, 'room:leave')).ok).toBe(true)
    expect((await sync(4)).winner).toBe(4)
    const record = await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })
    expect(record.status).toBe('FINISHED')
    expect(await prisma.matchParticipant.count({ where: { matchId } })).toBe(5)
    expect(await prisma.ratingChange.count({ where: { matchId } })).toBe(0)
    const replay = await request(server.app).get('/api/matches/' + matchId).set('Cookie', cookies[4]).expect(200)
    expect(replay.body.actions.length).toBeGreaterThan(1)
    expect(JSON.stringify(replay.body)).not.toMatch(/"(deck|hand|peek|index|rng|memory)"/)
  } finally {
    clients.forEach(client => client.disconnect())
    await platform.stop()
    await new Promise<void>(resolve => server.io.close(() => resolve()))
    await prisma.roomEvent.deleteMany({ where: { namespace } })
    await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  }
}, 30000)
