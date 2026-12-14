import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../config/database.config.js'
import { XuService } from '../modules/xu/xu.service.js'

it('counts both escrow sides in platform totals while the player sees only their own hold', async () => {
  const account = await prisma.account.create({ data: { displayName: 'Finance QA', isGuest: false } })
  const xu = new XuService(prisma)
  let stakeId: string | undefined
  try {
    await xu.walletView(account.id)
    const before = await xu.financeSummary(1)
    const hold = await xu.acceptStakeVsBot({ roomCode: randomUUID().slice(0, 6), game: 'CARO', humanId: account.id, stake: 200 })
    stakeId = hold.stakeId
    const during = await xu.financeSummary(1)
    expect(during.held - before.held).toBe(400)
    expect(during.conservationGap).toBe(before.conservationGap)
    expect((await xu.walletView(account.id)).held).toBe(200)
    await xu.cancelStake(stakeId)
    expect((await xu.financeSummary(1)).held).toBe(before.held)
  } finally {
    if (stakeId) {
      await xu.cancelStake(stakeId)
      await prisma.systemXuLedger.deleteMany({ where: { matchStakeId: stakeId } })
    }
    await prisma.account.delete({ where: { id: account.id } })
    await prisma.$disconnect()
  }
})
