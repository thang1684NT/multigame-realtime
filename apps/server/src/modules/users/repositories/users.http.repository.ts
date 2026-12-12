import { type Prisma, type PrismaClient } from '@prisma/client'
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
  session_deleteMany<T extends Prisma.SessionDeleteManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.SessionDeleteManyArgs>
  ) {
    return this.db.session.deleteMany(args)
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
