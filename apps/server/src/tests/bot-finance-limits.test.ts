import { randomUUID } from 'node:crypto'
import { afterAll, expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import {
  BOT_FINANCE_LIMITS_KEY, botFinanceLimitsFromRows, botFinanceSummary, getBotFinanceLimits, updateBotFinanceLimits
} from '../modules/xu/bot-finance.service.js'
import { XuService } from '../modules/xu/xu.service.js'

afterAll(() => prisma.$disconnect())

it('enforces all bot funding limits atomically and counts refunded stakes against the daily cap', async () => {
  const xu = new XuService(prisma)
  const where = { key: BOT_FINANCE_LIMITS_KEY }
  const previous = await prisma.platformConfig.findUnique({ where })
  const admin = await prisma.account.create({ data: { displayName: 'Bot finance QA', role: 'ADMIN', isGuest: false } })
  const room = () => ({ roomCode: randomUUID().slice(0, 6), game: 'CHESS' as const, humanId: admin.id, stake: 200 })
  try {
    const before = await botFinanceSummary(prisma)
    const starting = await xu.walletView(admin.id)
    const limits = {
      maxStake: 200, maxConcurrent: before.concurrent + 1, maxHeld: before.held + 200, dailyFundingCap: before.fundedToday + 200
    }
    await updateBotFinanceLimits(prisma, admin, limits)
    expect(await getBotFinanceLimits(prisma)).toEqual(limits)
    expect(botFinanceLimitsFromRows(await prisma.platformConfig.findMany({ where }))).toEqual(limits)
    expect(await prisma.auditLog.findFirst({ where: { actorId: admin.id, action: 'XU_BOT_LIMITS_UPDATE' } }))
      .toMatchObject({ details: { before: before.limits, after: limits } })

    await expect(xu.acceptStakeVsBot({ ...room(), stake: 500 })).rejects.toMatchObject({ code: 'BOT_STAKE_LIMIT' })
    const first = room()
    const hold = await xu.acceptStakeVsBot(first)
    expect(await xu.acceptStakeVsBot(first)).toEqual(hold)
    await expect(xu.acceptStakeVsBot(room())).rejects.toMatchObject({ code: 'BOT_CONCURRENT_LIMIT' })
    await updateBotFinanceLimits(prisma, admin, { ...limits, maxConcurrent: 0 })
    await expect(xu.acceptStakeVsBot(room())).rejects.toMatchObject({ code: 'BOT_HELD_LIMIT' })
    expect(await botFinanceSummary(prisma)).toMatchObject({
      concurrent: limits.maxConcurrent, held: limits.maxHeld, fundedToday: limits.dailyFundingCap, realizedNet: before.realizedNet
    })
    await xu.cancelStake(hold.stakeId)
    await expect(xu.acceptStakeVsBot(room())).rejects.toMatchObject({ code: 'BOT_DAILY_LIMIT' })
    expect(await prisma.matchStake.count({ where: { playerAId: admin.id } })).toBe(1)
    expect(await xu.walletView(admin.id)).toMatchObject({ balance: starting.balance, held: 0 })

    await updateBotFinanceLimits(prisma, admin, botFinanceLimitsFromRows([]))
    const next = await xu.acceptStakeVsBot({ ...room(), stake: 500 })
    await xu.cancelStake(next.stakeId)
    expect(await botFinanceSummary(prisma)).toMatchObject({
      concurrent: before.concurrent, held: before.held, fundedToday: before.fundedToday + 700, refunded: before.refunded + 700
    })
  } finally {
    if (previous) await prisma.platformConfig.update({ where, data: { value: previous.value! } })
    else await prisma.platformConfig.deleteMany({ where })
    const stakes = await prisma.matchStake.findMany({ where: { playerAId: admin.id }, select: { id: true } })
    for (const stake of stakes) await xu.cancelStake(stake.id)
    await prisma.systemXuLedger.deleteMany({ where: { matchStakeId: { in: stakes.map(stake => stake.id) } } })
    await prisma.auditLog.deleteMany({ where: { actorId: admin.id } })
    await prisma.account.delete({ where: { id: admin.id } })
  }
})
