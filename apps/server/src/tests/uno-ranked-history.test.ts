import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { createUnoDeck, finishUnoGame } from '../game-engines/uno/uno.engine.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { updateMatchScore } from '../modules/games/services/match-score.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { installPlatform } from '../realtime/socket.registry.js'

const server = createRealtimeServer(prisma)
const namespace = 'uno-ranked-' + randomUUID()
const users: Array<{ id: string; socket: Socket; cookie: string }> = []
const accounts: string[] = []
const matches: string[] = []
const ranked = { game: 'UNO', mode: 'RANKED' }
const send = (index: number, event: string, data: unknown = {}) => users[index].socket.timeout(10000).emitWithAck(event, data)
let platform: Awaited<ReturnType<typeof installPlatform>>

beforeAll(async () => {
  platform = await installPlatform(server.io, server.store, prisma, null, namespace)
  server.httpServer.listen(0, '127.0.0.1')
  await once(server.httpServer, 'listening')
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  for (let index = 0; index < 5; index++) {
    const username = 'mot' + randomUUID().replaceAll('-', '').slice(0, 12)
    const guest = index === 4
    const signup = await request(server.app).post(guest ? '/api/auth/guest' : '/api/auth/register').send(guest ? {} : {
      username, displayName: 'Cùng tên', email: username + '@example.test', password: randomUUID()
    }).expect(200)
    const cookie = signup.headers['set-cookie'][0].split(';')[0]
    accounts.push(signup.body.id)
    const socket = connect(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
    users.push({ id: signup.body.id, socket, cookie })
    await new Promise<void>(resolve => socket.once('session:ready', () => resolve()))
  }
}, 30000)

afterEach(async () => {
  for (const [index, user] of users.entries()) {
    if (server.store.getSocketRoomCode(user.socket.id!)) await send(index, 'room:leave')
    else await send(index, 'matchmaking:cancel')
  }
})

afterAll(async () => {
  for (const user of users) user.socket.disconnect()
  await platform?.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  const ids = accounts
  await prisma.roomEvent.deleteMany({ where: { namespace } })
  await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  await prisma.party.deleteMany({ where: { hostId: { in: ids } } })
  await prisma.matchRecord.deleteMany({ where: { id: { in: matches } } })
  await prisma.ratingChange.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.seasonRating.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.notification.deleteMany({ where: { accountId: { in: ids } } })
  await prisma.account.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
})

describe('MỘT! ranked and replay', () => {
  it('pairs four registered players, preserves a departed seat and settles the ranked result once', async () => {
    expect(await send(4, 'matchmaking:join', ranked)).toMatchObject({ ok: false })
    expect(await send(0, 'matchmaking:join', { ...ranked, xuStake: 200 })).toMatchObject({ ok: false })
    for (let index = 0; index < 3; index++) {
      expect(await send(index, 'matchmaking:join', ranked)).toMatchObject({ ok: true, result: { waiting: true, players: index + 1 } })
    }
    const paired = await send(3, 'matchmaking:join', ranked)
    expect(paired).toMatchObject({ ok: true, result: { waiting: false } })
    const code = paired.result.code as string
    const room = server.store.getRoom(code)!
    expect(room.players).toHaveLength(4)
    expect(new Set(room.players.map(player => player.nickname)).size).toBe(4)
    expect(room.settings?.xuStake).toBeUndefined()
    expect(await send(0, 'game:start', { code })).toMatchObject({ ok: true })
    const matchId = room.matchId!
    matches.push(matchId)
    expect(await send(3, 'room:leave')).toMatchObject({ ok: true })
    const state = room.unoState!
    const [winner, second, third, departed] = state.order
    const deck = createUnoDeck()
    const lastCard = deck.find(card => card.type === 'WILD')!
    state.startsAt = Date.now() - 1
    state.currentIndex = 0
    state.hands = { [winner]: [lastCard], [second]: [deck[1]], [third]: [deck[2], deck[3]], [departed]: [deck[0]] }
    expect(await send(0, 'uno:action', { code, matchId, clientActionId: randomUUID(),
      action: { type: 'play', cardId: lastCard.id, chosenColor: 'BLUE' } })).toMatchObject({ ok: true })
    const snapshot = structuredClone(room)
    delete snapshot.ratingResults
    await persistMatch(prisma, snapshot)
    expect(snapshot.players).toHaveLength(3)
    expect(snapshot.ratingResults).toEqual([winner, second, third, departed].map((socketId, index) => ({
      socketId, before: 400, after: [432, 411, 389, 368][index], placementPlayed: 1
    })))
    expect(await prisma.ratingChange.count({ where: { matchId } })).toBe(4)
    expect(await prisma.rating.count({ where: { accountId: { in: users.map(user => user.id) }, game: 'UNO', rankedPlayed: 1, played: 1 } })).toBe(4)
    const saved = await prisma.matchRecord.findUniqueOrThrow({ where: { id: matchId } })
    expect(saved.finalState).not.toHaveProperty('hands')
    expect(saved.finalState).not.toHaveProperty('drawPile')
    const history = await request(server.app).get('/api/matches?page=1&game=UNO&mode=RANKED').set('Cookie', users[3].cookie).expect(200)
    expect(history.body.items).toEqual([expect.objectContaining({ id: matchId, status: 'FINISHED' })])
    expect(history.body.items[0].participants).toHaveLength(4)
    const replayPath = '/api/matches/' + matchId
    await request(server.app).get(replayPath).set('Cookie', users[4].cookie).expect(404)
    // An older match may still contain an entire deck in storage.
    await prisma.matchRecord.update({ where: { id: matchId }, data: { finalState: JSON.parse(JSON.stringify(room.unoState)) } })
    const replay = await request(server.app).get(replayPath).set('Cookie', users[3].cookie).expect(200)
    expect(replay.body.finalState).toMatchObject({ awardPoints: 4, winnerSocketId: winner, departedSocketIds: [departed] })
    expect(replay.body.finalState).not.toHaveProperty('hands')
    expect(replay.body.finalState).not.toHaveProperty('drawPile')
    expect(replay.body.actions).toMatchObject([{ actor: winner, payload: { type: 'play', card: lastCard, chosenColor: 'BLUE' } }])
  }, 20000)

  it('skips balance checks and escrow for a three-person casual party', async () => {
    const ids = users.slice(0, 3).map(user => user.id)
    const party = await prisma.party.create({ data: {
      code: randomUUID().slice(0, 8).toUpperCase(), hostId: ids[0], members: ids,
      memberships: { create: ids.map(accountId => ({ accountId })) }
    } })
    const paired = await send(0, 'matchmaking:join', { game: 'UNO', mode: 'CASUAL', partyCode: party.code, xuStake: 20000 })
    expect(paired).toMatchObject({ ok: true, result: { waiting: false } })
    const room = server.store.getRoom(paired.result.code)!
    expect(room.players).toHaveLength(3)
    expect(room.xuStakeId).toBeUndefined()
    expect(room.xuLocked).toBeFalsy()
  })

  it('uses only ranked rounds for the K threshold and never lowers Elo below zero', async () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ game: 'UNO', visibility: 'PRIVATE', name: 'MỘT!', socketId: 'a', nickname: 'An', settings: { mode: 'RANKED' } })
    for (const id of ['b', 'c', 'd']) store.joinRoom({ code: room.code, socketId: id, nickname: id })
    for (const [index, player] of room.players.entries()) {
      const account = await prisma.account.create({ data: {
        displayName: player.nickname, isGuest: false,
        ratings: { create: { game: 'UNO', rating: 1, played: 20, rankedPlayed: index === 0 ? 10 : 9 } }
      } })
      accounts.push(account.id)
      Object.assign(player, { accountId: account.id, registered: true, ready: true })
    }
    expect(store.startGame({ code: room.code, socketId: 'a' }).ok).toBe(true)
    matches.push(room.matchId!)
    room.unoState = finishUnoGame(room.unoState!, 'a')
    await persistMatch(prisma, room)
    expect(room.ratingResults?.find(row => row.socketId === 'a')).toMatchObject({ before: 1, after: 17, placementPlayed: 10 })
    expect(room.ratingResults?.map(row => row.after).sort((a, b) => a - b)).toEqual([0, 0, 12, 17])
    const changes = await prisma.ratingChange.findMany({ where: { matchId: room.matchId } })
    expect(changes.filter(row => row.formula === 'elo-v1-k64')).toHaveLength(3)
    expect(changes.filter(row => row.formula === 'elo-v1-k32')).toHaveLength(1)
  })
})

it('resets the series when a smaller table starts and counts a terminal round only once', () => {
  const store = new LobbyStore()
  const { room } = store.createRoom({ game: 'UNO', name: 'MỘT!', nickname: 'An', socketId: 'a', visibility: 'PRIVATE' })
  for (const id of ['b', 'c']) store.joinRoom({ code: room.code, socketId: id, nickname: id })
  const start = () => store.startGame({ code: room.code, socketId: 'a' })
  expect(start().ok).toBe(true)
  room.unoState = finishUnoGame(room.unoState!, 'a')
  updateMatchScore(room)
  updateMatchScore(room)
  expect(room.matchScore?.completed).toBe(1)
  expect(room.matchScore?.players[0].wins).toBe(1)
  store.leaveRoom('c')
  expect(start().ok).toBe(true)
  expect(room.matchScore?.completed).toBe(0)
  expect(room.matchScore?.players.map(player => player.socketId)).toEqual(['a', 'b'])
})
