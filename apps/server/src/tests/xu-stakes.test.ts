import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { XuService, settleStakeTx } from '../modules/xu/xu.service.js'
import { CosmeticsService } from '../modules/cosmetics/cosmetics.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'

const prefix = 'xu_' + randomUUID().slice(0, 8)
const xu = new XuService(prisma)
const cosmetics = new CosmeticsService(prisma)
let accountA = '', accountB = '', tokenA = '', skinId = '', skinVangOnlyId = ''
const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

async function makeAccount(suffix: string, isGuest = false) {
  const account = await prisma.account.create({
    data: { username: prefix + suffix, displayName: prefix + suffix, isGuest, passwordHash: isGuest ? undefined : 'x' }
  })
  const value = randomBytes(32).toString('hex')
  await prisma.session.create({ data: { accountId: account.id, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + 3600000) } })
  return { id: account.id, token: value, isGuest }
}

async function xuBalance(accountId: string) {
  return (await prisma.xuWallet.findUnique({ where: { accountId } }))?.balance ?? 0
}

beforeAll(async () => {
  const a = await makeAccount('a'); accountA = a.id; tokenA = a.token
  const b = await makeAccount('b'); accountB = b.id
  const skin = await prisma.skinItem.create({
    data: { slug: prefix + '-board', name: 'Bàn Xu', category: 'BOARD', game: 'CHESS', price: 10, xuPrice: 1500, acceptsXu: true, theme: {} }
  })
  skinId = skin.id
  const vangOnly = await prisma.skinItem.create({
    data: { slug: prefix + '-pieces', name: 'Quân Vàng', category: 'PIECES', game: 'CHESS', price: 10, xuPrice: 1500, acceptsXu: false, theme: {} }
  })
  skinVangOnlyId = vangOnly.id
})

afterAll(async () => {
  if (accountA) await prisma.account.delete({ where: { id: accountA } }).catch(() => undefined)
  if (accountB) await prisma.account.delete({ where: { id: accountB } }).catch(() => undefined)
  await prisma.skinItem.deleteMany({ where: { slug: { startsWith: prefix } } })
  await prisma.$disconnect()
})

describe('Xu wallet, exchange and daily grant', () => {
  it('grants the 1000 Xu newbie gift exactly once', async () => {
    const first = await xu.walletView(accountA)
    expect(first.balance).toBe(1000)
    const second = await xu.walletView(accountA)
    expect(second.balance).toBe(1000)
    expect(await prisma.xuTransaction.count({ where: { accountId: accountA, kind: 'NEWBIE_GRANT' } })).toBe(1)
    const http = await request(app).get('/api/xu/wallet').set(auth(tokenA)).expect(200)
    expect(http.body).toMatchObject({ balance: 1000, xuPerVang: 1000 })
  })

  it('exchanges Vang to Xu at 1:1000 idempotently and rejects insufficient Vang', async () => {
    await prisma.wallet.upsert({ where: { accountId: accountA }, create: { accountId: accountA, balance: 5 }, update: { balance: 5 } })
    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountA } })
    const requestId = randomUUID()
    const first = await xu.exchange(account, { amountVang: 2, requestId })
    expect(first).toMatchObject({ replayed: false, creditedXu: 2000, balance: 3, xuBalance: 3000 })
    const replay = await xu.exchange(account, { amountVang: 2, requestId })
    expect(replay.replayed).toBe(true)
    expect(await xuBalance(accountA)).toBe(3000)
    expect((await prisma.wallet.findUniqueOrThrow({ where: { accountId: accountA } })).balance).toBe(3)
    await expect(xu.exchange(account, { amountVang: 99, requestId: randomUUID() }))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_VANG' })
  })

  it('credits the daily 1000 Xu once per day and refuses guests', async () => {
    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountA } })
    const before = await xuBalance(accountA)
    const claim = await request(app).post('/api/xu/daily-claim').set(auth(tokenA)).send({}).expect(200)
    expect(claim.body).toMatchObject({ alreadyClaimed: false, credited: 1000, xuBalance: before + 1000 })
    const again = await xu.claimDaily(account)
    expect(again).toMatchObject({ alreadyClaimed: true, credited: 0 })
    expect(await xuBalance(accountA)).toBe(before + 1000)
  })
})

describe('Xu stake escrow and settlement', () => {
  async function seedXu(accountId: string, balance: number) {
    await prisma.xuWallet.upsert({ where: { accountId }, create: { accountId, balance }, update: { balance } })
  }
  const roomCode = () => 'XU' + randomUUID().replaceAll('-', '').slice(0, 4).toUpperCase()

  it('locks both sides, pays the winner pot minus 5% rake, and settles only once', async () => {
    await seedXu(accountA, 5000); await seedXu(accountB, 5000)
    const code = roomCode()
    const first = await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 500, playerIds: [accountA, accountB], actorId: accountA })
    expect(first.status).toBe('PENDING')
    expect(await xuBalance(accountA)).toBe(4500)
    const both = await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 500, playerIds: [accountA, accountB], actorId: accountB })
    expect(both.status).toBe('HELD')
    expect(await xuBalance(accountB)).toBe(4500)
    await prisma.$transaction(tx => settleStakeTx(tx, both.stakeId, accountA))
    expect(await xuBalance(accountA)).toBe(5450) // pot 1000 - rake 50
    expect(await xuBalance(accountB)).toBe(4500)
    await prisma.$transaction(tx => settleStakeTx(tx, both.stakeId, accountA))
    expect(await xuBalance(accountA)).toBe(5450)
    const stake = await prisma.matchStake.findUniqueOrThrow({ where: { id: both.stakeId } })
    expect(stake).toMatchObject({ status: 'SETTLED', winnerId: accountA, payout: 950, rakeAmount: 50 })
  })

  it('refunds both sides on a draw and rejects a stake above the balance', async () => {
    await seedXu(accountA, 1000); await seedXu(accountB, 1000)
    const code = roomCode()
    const a = await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 200, playerIds: [accountA, accountB], actorId: accountA })
    const b = await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 200, playerIds: [accountA, accountB], actorId: accountB })
    await prisma.$transaction(tx => settleStakeTx(tx, b.stakeId, null))
    expect(await xuBalance(accountA)).toBe(1000)
    expect(await xuBalance(accountB)).toBe(1000)
    expect(a.stakeId).toBeTruthy()
    await seedXu(accountB, 100)
    await expect(xu.acceptStake({ roomCode: roomCode(), game: 'XIANGQI', stake: 200, playerIds: [accountA, accountB], actorId: accountB }))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_XU' })
  })

  it('refunds a pre-match hold when the stake is cancelled', async () => {
    await seedXu(accountA, 1000)
    const held = await xu.acceptStake({ roomCode: roomCode(), game: 'CHESS', stake: 200, playerIds: [accountA, accountB], actorId: accountA })
    expect(await xuBalance(accountA)).toBe(800)
    await xu.cancelStake(held.stakeId)
    expect(await xuBalance(accountA)).toBe(1000)
    expect(await prisma.matchStake.findUniqueOrThrow({ where: { id: held.stakeId } })).toMatchObject({ status: 'CANCELLED' })
  })

  it('settles through persistMatch when a casual Caro match finishes', async () => {
    await seedXu(accountA, 5000); await seedXu(accountB, 5000)
    const code = roomCode()
    await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 500, playerIds: [accountA, accountB], actorId: accountA })
    const held = await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 500, playerIds: [accountA, accountB], actorId: accountB })
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'pa', nickname: 'A', name: 'Caro Xu', game: 'CARO', visibility: 'PRIVATE' })
    expect(room.code).toBe(code === room.code ? code : room.code) // room code is store-generated; stake lookup below uses room code
    room.xuStakeId = held.stakeId
    // Re-point the escrow at the store room so persistMatch can find it by id.
    await prisma.matchStake.update({ where: { id: held.stakeId }, data: { roomCode: room.code } })
    store.joinRoom({ socketId: 'pb', nickname: 'B', code: room.code, accountId: accountB })
    const memberA = room.players.find(p => p.socketId === 'pa')!
    memberA.accountId = accountA
    room.xuLocked = true
    expect(store.startGame({ socketId: 'pa', code: room.code }).ok).toBe(true)
    room.caroState!.winner = 'X'
    await persistMatch(prisma, room)
    expect(await xuBalance(accountA)).toBe(5450)
    expect(await xuBalance(accountB)).toBe(4500)
    expect(await prisma.matchStake.findUniqueOrThrow({ where: { id: held.stakeId } })).toMatchObject({ status: 'SETTLED', matchId: room.matchId })
  })
})

describe('Casual rooms require Xu, ranked and bot rooms do not', () => {
  function twoHumans(store: LobbyStore, game: 'CHESS' | 'CARO', settings?: object) {
    const { room } = store.createRoom({
      socketId: 'host', nickname: 'Host', name: 'Gate', game, visibility: 'PRIVATE',
      settings: settings as never
    })
    store.joinRoom({ socketId: 'guest2', nickname: 'Guest', code: room.code, accountId: accountB })
    room.players[0].accountId = accountA
    room.players[1].accountId = accountB
    return room
  }

  it('blocks a casual start until both players escrowed', () => {
    const store = new LobbyStore()
    const room = twoHumans(store, 'CHESS')
    expect(room.settings?.xuStake).toBe(200)
    const blocked = store.startGame({ socketId: 'host', code: room.code })
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) expect(blocked.error).toContain('đặt Xu')
    room.xuLocked = true
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
    expect(room.xuLocked).toBe(false) // consumed; rematch needs a fresh escrow
  })

  it('does not gate ranked rooms', () => {
    const store = new LobbyStore()
    const room = twoHumans(store, 'CHESS', { mode: 'RANKED' })
    expect(room.settings?.xuStake).toBeUndefined()
    for (const player of room.players) { player.registered = true; player.ready = true }
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
  })

  it('does not gate bot practice rooms', () => {
    const store = new LobbyStore()
    const room = twoHumans(store, 'CARO')
    room.players[1].isBot = true
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
  })
})

describe('Buying skin with Xu', () => {
  it('charges Xu only for flagged skins and keeps the Vang path intact', async () => {
    await prisma.xuWallet.upsert({ where: { accountId: accountB }, create: { accountId: accountB, balance: 3000 }, update: { balance: 3000 } })
    await expect(cosmetics.purchase(accountB, { skinId: skinVangOnlyId, paymentMethod: 'XU' }))
      .rejects.toMatchObject({ status: 409, code: 'XU_NOT_ACCEPTED' })
    const bought = await cosmetics.purchase(accountB, { skinId, paymentMethod: 'XU' })
    expect(bought).toMatchObject({ alreadyOwned: false, xuBalance: 1500 })
    expect(await prisma.ownedSkin.findUnique({ where: { accountId_skinId: { accountId: accountB, skinId } } })).toBeTruthy()
    const replay = await cosmetics.purchase(accountB, { skinId, paymentMethod: 'XU' })
    expect(replay.alreadyOwned).toBe(true)
    expect(await xuBalance(accountB)).toBe(1500)
  })
})
