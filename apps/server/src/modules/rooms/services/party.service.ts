import type { PrismaClient } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import { PublicError, hasDatabaseCode } from '../../../shared/errors/public.error.js'
import { PartyRepository } from '../repositories/party.repository.js'

const include = {
  memberships: {
    orderBy: [{ joinedAt: 'asc' as const }, { accountId: 'asc' as const }],
    include: { account: { select: { id: true, displayName: true } } }
  }
}
const conflict = () =>
  new PublicError(
    409,
    'PARTY_CONFLICT',
    'Party vừa thay đổi hoặc bạn đã ở trong party khác. Hãy tải lại.'
  )
export class Parties {
  private readonly repository: PartyRepository
  constructor(prisma: PrismaClient) {
    this.repository = new PartyRepository(prisma)
  }
  async mine(accountId: string) {
    const membership = await this.repository.partyMemberFindUnique({
      where: { accountId },
      include: { party: { include } }
    })
    if (!membership) return null
    const { memberships, ...party } = membership.party
    return {
      ...party,
      members: memberships.map((item) => item.accountId),
      players: memberships.map((item) => item.account)
    }
  }
  async create(accountId: string) {
    try {
      return await this.repository.partyCreate({
        data: {
          code: randomBytes(4).toString('hex').toUpperCase(),
          hostId: accountId,
          members: [accountId],
          memberships: { create: { accountId } }
        }
      })
    } catch (error) {
      if (hasDatabaseCode(error, 'P2002')) throw conflict()
      throw error
    }
  }
  async join(accountId: string, code: string) {
    try {
      await this.repository.transaction(async (tx) => {
        if (await tx.partyMemberFindUnique({ where: { accountId } })) throw conflict()
        const party = await tx.partyFindUnique({ where: { code }, include: { memberships: true } })
        if (!party || party.memberships.length >= 8)
          throw new PublicError(404, 'PARTY_UNAVAILABLE', 'Party không tồn tại hoặc đã đầy.')
        const ids = party.memberships.map((item) => item.accountId)
        if (
          await tx.friendshipCount({
            where: {
              status: 'BLOCKED',
              OR: [
                { lowId: accountId, highId: { in: ids } },
                { highId: accountId, lowId: { in: ids } }
              ]
            }
          })
        )
          throw new PublicError(403, 'PARTY_BLOCKED', 'Không thể tham gia party này.')
        const updated = await tx.partyUpdateMany({
          where: { id: party.id, version: party.version },
          data: { members: [...ids, accountId], version: { increment: 1 } }
        })
        if (!updated.count) throw conflict()
        await tx.partyMemberCreate({ data: { partyId: party.id, accountId } })
      })
      return { ok: true }
    } catch (error) {
      if (hasDatabaseCode(error, 'P2002') || hasDatabaseCode(error, 'P2034')) throw conflict()
      throw error
    }
  }
  async leave(accountId: string, code: string) {
    await this.repository.transaction(async (tx) => {
      const membership = await tx.partyMemberFindUnique({
        where: { accountId },
        include: {
          party: {
            include: { memberships: { orderBy: [{ joinedAt: 'asc' }, { accountId: 'asc' }] } }
          }
        }
      })
      if (!membership || membership.party.code !== code)
        throw new PublicError(404, 'PARTY_NOT_FOUND', 'Không tìm thấy party.')
      const party = membership.party,
        members = party.memberships
          .filter((item) => item.accountId !== accountId)
          .map((item) => item.accountId)
      const changed = await tx.partyUpdateMany({
        where: { id: party.id, version: party.version },
        data: {
          members,
          hostId: party.hostId === accountId ? (members[0] ?? accountId) : party.hostId,
          version: { increment: 1 }
        }
      })
      if (!changed.count) throw conflict()
      await tx.partyMemberDelete({ where: { accountId } })
      if (!members.length) await tx.partyDelete({ where: { id: party.id } })
    })
    return { ok: true }
  }
}
