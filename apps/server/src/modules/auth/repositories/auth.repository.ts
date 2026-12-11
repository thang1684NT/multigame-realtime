import type { Prisma, PrismaClient } from '@prisma/client'
export class AuthRepository {
  constructor(private readonly db: PrismaClient | Prisma.TransactionClient) {}
  sessionFindUnique<T extends Prisma.SessionFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.SessionFindUniqueArgs>
  ) {
    return this.db.session.findUnique(args)
  }
  sessionCreate<T extends Prisma.SessionCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.SessionCreateArgs>
  ) {
    return this.db.session.create(args)
  }
  accountCreate<T extends Prisma.AccountCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountCreateArgs>
  ) {
    return this.db.account.create(args)
  }
  accountUpdate<T extends Prisma.AccountUpdateArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountUpdateArgs>
  ) {
    return this.db.account.update(args)
  }
  sessionDeleteMany<T extends Prisma.SessionDeleteManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.SessionDeleteManyArgs>
  ) {
    return this.db.session.deleteMany(args)
  }
  accountFindFirst<T extends Prisma.AccountFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindFirstArgs>
  ) {
    return this.db.account.findFirst(args)
  }
}
