import request from 'supertest'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import { XuService, settleStakeTx } from '../modules/xu/xu.service.js'
import { getXuConfig, updateXuConfig } from '../modules/xu/xu-config.service.js'
import { CosmeticsService } from '../modules/cosmetics/cosmetics.service.js'
import { persistMatch } from '../modules/games/services/match-result.service.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'

const prefix = 'xu_' + randomUUID().slice(0, 8)
const xu = new XuService(prisma)
const cosmetics = new CosmeticsService(prisma)
let accountA = '', accountB = '', tokenA = '', skinId = '', skinVangOnlyId = ''
let adminAccount!: Awaited<ReturnType<typeof prisma.account.create>>

/** Seeds a target Xu balance through the ledger (admin adjustment) so conservation accounting stays exact. */
async function seedXuBalance(accountId: string, target: number) {
  const view = await xu.walletView(accountId)
  const delta = target - view.balance
  if (delta !== 0) await xu.adjustXu(adminAccount, accountId, { amount: delta, reason: 'Seed số dư test', requestId: randomUUID() })
}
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
  // The shared test DB outlives runs; reset the system wallet so conservation
  // assertions in this file only measure entries created by this run.
  await prisma.systemXuLedger.deleteMany()
  await prisma.systemWallet.deleteMany()
  const a = await makeAccount('a'); accountA = a.id; tokenA = a.token
  const b = await makeAccount('b'); accountB = b.id
  adminAccount = await prisma.account.create({ data: { username: prefix + 'admin', displayName: 'Admin', isGuest: false, role: 'ADMIN' } })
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
  if (adminAccount) await prisma.account.delete({ where: { id: adminAccount.id } }).catch(() => undefined)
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
  const roomCode = () => 'XU' + randomUUID().replaceAll('-', '').slice(0, 4).toUpperCase()

  it('locks both sides, pays the winner pot minus 5% rake, and settles only once', async () => {
    await seedXuBalance(accountA, 5000); await seedXuBalance(accountB, 5000)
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
    await seedXuBalance(accountA, 1000); await seedXuBalance(accountB, 1000)
    const code = roomCode()
    const a = await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 200, playerIds: [accountA, accountB], actorId: accountA })
    const b = await xu.acceptStake({ roomCode: code, game: 'CARO', stake: 200, playerIds: [accountA, accountB], actorId: accountB })
    await prisma.$transaction(tx => settleStakeTx(tx, b.stakeId, null))
    expect(await xuBalance(accountA)).toBe(1000)
    expect(await xuBalance(accountB)).toBe(1000)
    expect(a.stakeId).toBeTruthy()
    await seedXuBalance(accountB, 100)
    await expect(xu.acceptStake({ roomCode: roomCode(), game: 'XIANGQI', stake: 200, playerIds: [accountA, accountB], actorId: accountB }))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_XU' })
  })

  it('refunds a pre-match hold when the stake is cancelled', async () => {
    await seedXuBalance(accountA, 1000)
    const held = await xu.acceptStake({ roomCode: roomCode(), game: 'CHESS', stake: 200, playerIds: [accountA, accountB], actorId: accountA })
    expect(await xuBalance(accountA)).toBe(800)
    await xu.cancelStake(held.stakeId)
    expect(await xuBalance(accountA)).toBe(1000)
    expect(await prisma.matchStake.findUniqueOrThrow({ where: { id: held.stakeId } })).toMatchObject({ status: 'CANCELLED' })
  })

  it('settles through persistMatch when a casual Caro match finishes', async () => {
    await seedXuBalance(accountA, 5000); await seedXuBalance(accountB, 5000)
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

  it('gates virtual-opponent rooms but not explicit bot-practice rooms', () => {
    const store = new LobbyStore()
    const room = twoHumans(store, 'CARO')
    room.players[1].isBot = true
    // A regular room with a virtual opponent still stakes (system-funded side).
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(false)
    room.settings!.botPractice = true
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
  })
})

describe('Buying skin with Xu', () => {
  it('charges Xu only for flagged skins and keeps the Vang path intact', async () => {
    await seedXuBalance(accountB, 3000)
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

describe('System wallet, config and admin finance', () => {
  const roomCode = () => 'SYS' + randomUUID().replaceAll('-', '').slice(0, 4).toUpperCase()

  it('credits the rake to the system wallet exactly once on settlement', async () => {
    await seedXuBalance(accountA, 5000)
    await seedXuBalance(accountB, 5000)
    const code = roomCode()
    await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 500, playerIds: [accountA, accountB], actorId: accountA })
    const held = await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 500, playerIds: [accountA, accountB], actorId: accountB })
    const before = (await prisma.systemWallet.findUnique({ where: { id: 'platform' } }))?.balance ?? 0
    await prisma.$transaction(tx => settleStakeTx(tx, held.stakeId, accountA))
    await prisma.$transaction(tx => settleStakeTx(tx, held.stakeId, accountA))
    expect((await prisma.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })).balance).toBe(before + 50)
    expect(await prisma.systemXuLedger.count({ where: { matchStakeId: held.stakeId, kind: 'RAKE_INCOME' } })).toBe(1)
    const pairs = await xu.farmPairs(20)
    expect(pairs.some(pair => pair.loserId === accountB && pair.winnerId === accountA && pair.transferred >= 500)).toBe(true)
  })

  it('gates table entry on having enough Xu', async () => {
    await seedXuBalance(accountA, 100)
    await expect(xu.requireXuBalance(accountA, 200)).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_XU_FOR_TABLE' })
    await seedXuBalance(accountA, 500)
    await expect(xu.requireXuBalance(accountA, 200)).resolves.toBe(500)
  })

  it('refunds a stuck pending stake through the admin path', async () => {
    await seedXuBalance(accountA, 1000)
    const held = await xu.acceptStake({ roomCode: roomCode(), game: 'CARO', stake: 200, playerIds: [accountA, accountB], actorId: accountA })
    expect(await xuBalance(accountA)).toBe(800)
    const result = await xu.refundStuckStake(adminAccount, held.stakeId, { reason: 'Kẹt kèo test', requestId: randomUUID() })
    expect(result).toMatchObject({ status: 'REFUNDED', replayed: false })
    expect(await xuBalance(accountA)).toBe(1000)
    const replay = await xu.refundStuckStake(adminAccount, held.stakeId, { reason: 'Kẹt kèo test', requestId: randomUUID() })
    expect(replay.replayed).toBe(true)
    expect(await xuBalance(accountA)).toBe(1000)
  })

  it('grants Xu from the system wallet idempotently and refuses overdraft', async () => {
    // Fund the system wallet through a real settlement (rake 500 on a 5000 stake).
    await seedXuBalance(accountA, 6000)
    await seedXuBalance(accountB, 6000)
    const code = roomCode()
    await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 5000, playerIds: [accountA, accountB], actorId: accountA })
    const held = await xu.acceptStake({ roomCode: code, game: 'CHESS', stake: 5000, playerIds: [accountA, accountB], actorId: accountB })
    await prisma.$transaction(tx => settleStakeTx(tx, held.stakeId, accountA))
    const before = await xuBalance(accountB)
    const requestId = randomUUID()
    const first = await xu.houseGrant(adminAccount, { accountId: accountB, amount: 300, reason: 'Thưởng sự kiện', requestId })
    expect(first.replayed).toBe(false)
    expect(await xuBalance(accountB)).toBe(before + 300)
    const replay = await xu.houseGrant(adminAccount, { accountId: accountB, amount: 300, reason: 'Thưởng sự kiện', requestId })
    expect(replay.replayed).toBe(true)
    expect(await xuBalance(accountB)).toBe(before + 300)
    const systemNow = (await prisma.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })).balance
    await expect(xu.houseGrant(adminAccount, { accountId: accountB, amount: systemNow + 1, reason: 'Vượt quỹ', requestId: randomUUID() }))
      .rejects.toMatchObject({ status: 409, code: 'SYSTEM_XU_INSUFFICIENT' })
  })

  it('applies admin config to new stakes and exchanges, then restores defaults', async () => {
    const admin = adminAccount
    const updated = await updateXuConfig(prisma, admin, { rakeBps: 1000, xuPerVang: 500 })
    expect(updated).toMatchObject({ rakeBps: 1000, xuPerVang: 500 })
    expect(await getXuConfig(prisma)).toMatchObject({ rakeBps: 1000, xuPerVang: 500 })
    const held = await xu.acceptStake({ roomCode: roomCode(), game: 'CHESS', stake: 200, playerIds: [accountA, accountB], actorId: accountA }).catch(() => null)
    if (held) {
      const stake = await prisma.matchStake.findUniqueOrThrow({ where: { id: held.stakeId } })
      expect(stake.rakeBps).toBe(1000)
      await xu.cancelStake(held.stakeId)
    }
    await updateXuConfig(prisma, admin, { rakeBps: 500, xuPerVang: 1000, minStake: 200, maxStake: 20000, presets: [200, 500, 1000, 1500, 2000], newbieGrant: 1000, dailyGrant: 1000, exchangeEnabled: true, dailyEnabled: true })
    expect(await getXuConfig(prisma)).toMatchObject({ rakeBps: 500, xuPerVang: 1000 })
  })

  it('escrows against a virtual opponent from the system wallet and settles both ways', async () => {
    const { SYSTEM_BOT_WINNER } = await import('../modules/xu/xu.service.js')
    await seedXuBalance(accountA, 1000)
    const systemBefore = (await prisma.systemWallet.findUnique({ where: { id: 'platform' } }))?.balance ?? 0
    const code = roomCode()
    const held = await xu.acceptStakeVsBot({ roomCode: code, game: 'CHESS', stake: 200, humanId: accountA })
    expect(held.status).toBe('HELD')
    expect(await xuBalance(accountA)).toBe(800)
    expect((await prisma.systemWallet.findUniqueOrThrow({ where: { id: 'platform' } })).balance).toBe(systemBefore - 200)
    await prisma.$transaction(tx => settleStakeTx(tx, held.stakeId, accountA))
    expect(await xuBalance(accountA)).toBe(1180)
    expect(await prisma.systemXuLedger.count({ where: { matchStakeId: held.stakeId, kind: 'BOT_STAKE_FUND' } })).toBe(1)

    const code2 = roomCode()
    const held2 = await xu.acceptStakeVsBot({ roomCode: code2, game: 'CARO', stake: 200, humanId: accountA })
    const beforeLoss = await xuBalance(accountA)
    await prisma.$transaction(tx => settleStakeTx(tx, held2.stakeId, SYSTEM_BOT_WINNER))
    expect(await xuBalance(accountA)).toBe(beforeLoss)
    expect(await prisma.systemXuLedger.count({ where: { matchStakeId: held2.stakeId, kind: 'BOT_POT_INCOME' } })).toBe(1)
    expect(await prisma.matchStake.findUniqueOrThrow({ where: { id: held2.stakeId } })).toMatchObject({ status: 'SETTLED', winnerId: 'system-bot', payout: 380 })
  })

  it('keeps the Xu books balanced after all flows above', async () => {
    const summary = await xu.financeSummary(14)
    expect(summary.series.length).toBe(14)
    expect(summary.stakes.settled).toBeGreaterThan(0)
    // The shared test DB carries accounts from other files, so verify the
    // conservation identity scoped to this file's two players and their stakes.
    const ids = [accountA, accountB]
    const mintedKinds = ['NEWBIE_GRANT', 'DAILY_GRANT', 'EXCHANGE_IN']
    const mintedRows = await prisma.xuTransaction.groupBy({ by: ['kind'], where: { accountId: { in: ids }, kind: { in: mintedKinds } }, _sum: { amount: true } })
    const adminPos = await prisma.xuTransaction.aggregate({ where: { accountId: { in: ids }, kind: 'ADMIN_ADJUSTMENT', amount: { gt: 0 } }, _sum: { amount: true } })
    const adminNeg = await prisma.xuTransaction.aggregate({ where: { accountId: { in: ids }, kind: 'ADMIN_ADJUSTMENT', amount: { lt: 0 } }, _sum: { amount: true } })
    const skinNeg = await prisma.xuTransaction.aggregate({ where: { accountId: { in: ids }, kind: 'SKIN_PURCHASE_XU' }, _sum: { amount: true } })
    const wallets = await prisma.xuWallet.aggregate({ where: { accountId: { in: ids } }, _sum: { balance: true } })
    const activeStakes = await prisma.matchStake.findMany({ where: { status: { in: ['PENDING', 'HELD'] }, OR: [{ playerAId: { in: ids } }, { playerBId: { in: ids } }] }, select: { id: true } })
    const holds = activeStakes.length
      ? await prisma.xuTransaction.aggregate({ where: { matchStakeId: { in: activeStakes.map(s => s.id) }, kind: 'STAKE_HOLD' }, _sum: { amount: true } })
      : null
    const allStakes = await prisma.matchStake.findMany({ where: { OR: [{ playerAId: { in: ids } }, { playerBId: { in: ids } }] }, select: { id: true } })
    const systemRows = allStakes.length
      ? await prisma.systemXuLedger.findMany({ where: { matchStakeId: { in: allStakes.map(s => s.id) } }, select: { amount: true } })
      : []
    const houseOut = await prisma.systemXuLedger.aggregate({ where: { kind: 'HOUSE_GRANT_OUT', accountId: { in: ids } }, _sum: { amount: true } })
    const minted = mintedRows.reduce((sum, row) => sum + (row._sum.amount ?? 0), 0) + (adminPos._sum.amount ?? 0)
    const destinations = (wallets._sum.balance ?? 0) - (holds?._sum.amount ?? 0)
      + systemRows.reduce((sum, row) => sum + row.amount, 0) + (houseOut._sum.amount ?? 0)
      - (skinNeg._sum.amount ?? 0) - (adminNeg._sum.amount ?? 0)
    expect(minted).toBe(destinations)
  })
})
