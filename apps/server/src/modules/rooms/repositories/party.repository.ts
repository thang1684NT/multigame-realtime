import type { Prisma, PrismaClient } from '@prisma/client'
export class PartyRepository {
  constructor(private readonly db: PrismaClient | Prisma.TransactionClient) {}
  partyMemberFindUnique<T extends Prisma.PartyMemberFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyMemberFindUniqueArgs>
  ) {
    return this.db.partyMember.findUnique(args)
  }
  partyCreate<T extends Prisma.PartyCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyCreateArgs>
  ) {
    return this.db.party.create(args)
  }
  partyFindUnique<T extends Prisma.PartyFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyFindUniqueArgs>
  ) {
    return this.db.party.findUnique(args)
  }
  friendshipCount<T extends Prisma.FriendshipCountArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipCountArgs>
  ) {
    return this.db.friendship.count(args)
  }
  partyUpdateMany<T extends Prisma.PartyUpdateManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyUpdateManyArgs>
  ) {
    return this.db.party.updateMany(args)
  }
  partyMemberCreate<T extends Prisma.PartyMemberCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyMemberCreateArgs>
  ) {
    return this.db.partyMember.create(args)
  }
  partyMemberDelete<T extends Prisma.PartyMemberDeleteArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyMemberDeleteArgs>
  ) {
    return this.db.partyMember.delete(args)
  }
  partyDelete<T extends Prisma.PartyDeleteArgs>(
    args: Prisma.SelectSubset<T, Prisma.PartyDeleteArgs>
  ) {
    return this.db.party.delete(args)
  }
  async transaction<T>(action: (repository: PartyRepository) => Promise<T>): Promise<T> {
    if (!('$transaction' in this.db)) return action(this)
    return this.db.$transaction((tx) => action(new PartyRepository(tx)))
  }
}
