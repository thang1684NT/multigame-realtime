import { type Prisma, type PrismaClient } from '@prisma/client'
import { serialTransaction } from '../../../shared/database/transaction.js'
export class UsersHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  xiangqiRating_findMany<T extends Prisma.XiangqiRatingFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.XiangqiRatingFindManyArgs>) {
    return this.db.xiangqiRating.findMany(args)
  }
  chessRating_findMany<T extends Prisma.ChessRatingFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.ChessRatingFindManyArgs>) {
    return this.db.chessRating.findMany(args)
  }
  rating_findMany<T extends Prisma.RatingFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.RatingFindManyArgs>
  ) {
    return this.db.rating.findMany(args)
  }
  achievement_findMany<T extends Prisma.AchievementFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.AchievementFindManyArgs>
  ) {
    return this.db.achievement.findMany(args)
  }
  account_update<T extends Prisma.AccountUpdateArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountUpdateArgs>
  ) {
    return this.db.account.update(args)
  }
  changePassword(
    sessionId: string,
    expectedHash: string,
    passwordHash: string,
    replacement: Pick<Prisma.SessionUncheckedCreateInput, 'accountId' | 'tokenHash' | 'expiresAt'>
  ) {
    return serialTransaction(this.db, async (tx) => {
      // bcrypt runs before the transaction. Recheck both the verified hash and the caller's session.
      const { count } = await tx.account.updateMany({
        where: {
          id: replacement.accountId,
          passwordHash: expectedHash,
          isGuest: false,
          sessions: { some: { id: sessionId, expiresAt: { gt: new Date() } } }
        },
        data: { passwordHash }
      })
      if (count !== 1) return null
      await tx.session.deleteMany({ where: { accountId: replacement.accountId } })
      const session = await tx.session.create({ data: replacement, select: { account: true } })
      return session.account
    })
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
}
