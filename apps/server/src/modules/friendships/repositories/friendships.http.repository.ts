import { type Prisma, type PrismaClient } from '@prisma/client'
export class FriendshipsHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  friendship_findMany<T extends Prisma.FriendshipFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipFindManyArgs>
  ) {
    return this.db.friendship.findMany(args)
  }
  account_findMany<T extends Prisma.AccountFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindManyArgs>
  ) {
    return this.db.account.findMany(args)
  }
  account_findUnique<T extends Prisma.AccountFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindUniqueArgs>
  ) {
    return this.db.account.findUnique(args)
  }
  friendship_findUnique<T extends Prisma.FriendshipFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipFindUniqueArgs>
  ) {
    return this.db.friendship.findUnique(args)
  }
  friendship_create<T extends Prisma.FriendshipCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipCreateArgs>
  ) {
    return this.db.friendship.create(args)
  }
  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(fn)
  }
}
