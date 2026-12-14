import { randomBytes, randomUUID } from 'node:crypto'
import type { Game } from '@prisma/client'
import type { DailyMissionsView } from '@multigame/contracts/cosmetics'
import request from 'supertest'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { hashToken } from '../modules/auth/services/auth.service.js'
import * as xuConfig from '../modules/xu/xu-config.service.js'
import { XuService } from '../modules/xu/xu.service.js'

const xu = new XuService(prisma)
const path = '/api/xu/missions'
const config = { ...xuConfig.XU_CONFIG_DEFAULTS, newbieGrant: 750 }
const accountIds: string[] = []
const matchIds: string[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T17:10:00Z') })
  vi.spyOn(xuConfig, 'getXuConfig').mockResolvedValue(config)
})

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await prisma.matchRecord.deleteMany({ where: { id: { in: matchIds.splice(0) } } })
  await prisma.account.deleteMany({ where: { id: { in: accountIds.splice(0) } } })
})

afterAll(async () => { await prisma.$disconnect() })

async function player(isGuest = false) {
  const token = randomBytes(32).toString('hex')
  const account = await prisma.account.create({
    data: {
      displayName: 'Mission player', isGuest,
      sessions: { create: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 2 * 86400000) } }
    }
  })
  accountIds.push(account.id)
  const headers = { Authorization: `Bearer ${token}` }
  return {
    account, headers,
    view: async (): Promise<DailyMissionsView> => (await request(app).get(path).set(headers).expect(200)).body,
    claim: (id: string, body: object = {}) => request(app).post(`${path}/${id}/claim`).set(headers).send(body)
  }
}

async function match(accountId: string, game: Game, {
  endedAt = new Date(), status = 'FINISHED', winners = ['mine'], draw = false, member = true
} = {}) {
  const id = randomUUID()
  matchIds.push(id)
  await prisma.matchRecord.create({
    data: {
      id, roomCode: 'DAILY', game, config: {}, status, endedAt,
      participants: [{ socketId: 'theirs' }, { accountId, socketId: 'mine' }],
      result: { winners, draw }, memberships: member ? { create: { accountId } } : undefined
    }
  })
}

describe('Daily Xu missions', () => {
  it('counts only finished memberships in the Vietnam day and requires a non-draw win by the account socket', async () => {
    const { account, view, claim } = await player()
    await match(account.id, 'CHESS', { endedAt: new Date('2026-12-14T16:59:59.999Z') })
    await match(account.id, 'CHESS', { endedAt: new Date('2026-12-15T17:00:00Z') })
    await match(account.id, 'CHESS', { status: 'IN_GAME' })
    await match(account.id, 'CHESS', { member: false })
    const initial = await view()
    expect(initial.dateKey).toBe('2026-12-15')
    expect(initial.missions.map(mission => mission.progress)).toEqual([0, 0, 0])

    await match(account.id, 'CARO', { endedAt: new Date('2026-12-14T17:00:00Z'), winners: ['theirs'] })
    expect((await view()).missions.map(mission => mission.progress)).toEqual([1, 0, 1])
    await match(account.id, 'CARO', { draw: true, winners: ['mine', 'theirs'] })
    expect((await view()).missions).toMatchObject([
      { id: 'finish-one', progress: 1, target: 1, reward: 50, completed: true, claimed: false },
      { id: 'win-one', progress: 0, target: 1, reward: 100, completed: false, claimed: false },
      { id: 'play-two-games', progress: 1, target: 2, reward: 100, completed: false, claimed: false }
    ])
    expect((await claim('win-one').expect(409)).body.code).toBe('MISSION_INCOMPLETE')
    await claim('play-two-games').expect(409)
    expect(await prisma.xuTransaction.count({ where: { accountId: account.id } })).toBe(0)

    await match(account.id, 'PICTIONARY', { winners: ['another', 'mine'] })
    expect((await view()).missions.map(mission => mission.progress)).toEqual([1, 1, 2])
    await claim('win-one').expect(200, { alreadyClaimed: false, credited: 100, xuBalance: 850 })
    await claim('play-two-games').expect(200, { alreadyClaimed: false, credited: 100, xuBalance: 950 })
    expect((await view()).missions.map(mission => mission.claimed)).toEqual([false, true, true])
  })

  it('credits once across concurrent claims and resets progress and claim keys at Vietnam midnight', async () => {
    const { account, view, claim } = await player()
    await match(account.id, 'CARO')
    const responses = await Promise.all([claim('finish-one').expect(200), claim('finish-one').expect(200)])
    expect(responses.map(response => response.body)).toEqual(expect.arrayContaining([
      { alreadyClaimed: false, credited: 50, xuBalance: 800 },
      { alreadyClaimed: true, credited: 0, xuBalance: 800 }
    ]))
    expect((await view()).missions[0].claimed).toBe(true)
    expect(await xu.walletView(account.id)).toMatchObject({ balance: 800, dailyClaimedToday: false })
    vi.setSystemTime(new Date('2026-12-15T17:00:00Z'))
    expect((await view()).missions[0]).toMatchObject({ progress: 0, completed: false, claimed: false })
    await claim('finish-one').expect(409)
    await match(account.id, 'CHESS')
    await claim('finish-one').expect(200, { alreadyClaimed: false, credited: 50, xuBalance: 850 })
  })

  it('rejects guest access, client-supplied progress or rewards, unknown missions and disabled grants', async () => {
    const guest = await player(true)
    await request(app).get(path).set(guest.headers).expect(403)
    await guest.claim('finish-one').expect(403)
    const { account, headers, claim } = await player()
    await match(account.id, 'CARO')
    await request(app).get(path).set(headers).query({ accountId: guest.account.id }).expect(400)
    await claim('unknown').expect(400)
    await claim('finish-one', { reward: 500, completed: true }).expect(400)
    await claim('finish-one').query({ dateKey: '2026-12-14' }).expect(400)
    vi.mocked(xuConfig.getXuConfig).mockResolvedValue({ ...config, dailyEnabled: false })
    await request(app).get(path).set(headers).expect(409)
    expect((await claim('finish-one').expect(409)).body.code).toBe('XU_DAILY_DISABLED')
    expect(await prisma.xuTransaction.count({ where: { accountId: account.id } })).toBe(0)
  })
})

describe('Xu wallet', () => {
  it('replays the original credit after a rate change and rejects a different Vàng amount for the same request', async () => {
    const { account } = await player()
    await prisma.wallet.create({ data: { accountId: account.id, balance: 10 } })
    const input = { amountVang: 2, requestId: randomUUID() }
    const first = await xu.exchange(account, input)
    expect(first).toMatchObject({ replayed: false, creditedXu: 2000, balance: 8, xuBalance: 2750 })
    vi.mocked(xuConfig.getXuConfig).mockResolvedValue({ ...config, xuPerVang: 500 })
    await expect(xu.exchange(account, { ...input, amountVang: 4 })).rejects.toMatchObject({ status: 409, code: 'REQUEST_CONFLICT' })
    expect(await xu.exchange(account, input)).toEqual({ ...first, replayed: true })
  })

  it('counts only the caller’s pending holds and includes fully held stakes for both players', async () => {
    const a = (await player()).account.id
    const b = (await player()).account.id
    const stake = { playerIds: [a, b] as [string, string], game: 'CARO' as const, stake: 200 }
    const roomCode = randomUUID()
    await xu.acceptStake({ ...stake, roomCode, actorId: a })
    await xu.acceptStake({ ...stake, roomCode: randomUUID(), actorId: b })
    expect((await xu.walletView(a)).held).toBe(200)
    await xu.acceptStake({ ...stake, roomCode, actorId: b })
    expect((await xu.walletView(a)).held).toBe(200)
    expect((await xu.walletView(b)).held).toBe(400)
  })
})
