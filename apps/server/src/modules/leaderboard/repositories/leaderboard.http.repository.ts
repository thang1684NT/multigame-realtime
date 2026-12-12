import { type Prisma, type PrismaClient } from '@prisma/client'
export class LeaderboardHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  xiangqiRating_findMany<T extends Prisma.XiangqiRatingFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.XiangqiRatingFindManyArgs>) {
    return this.db.xiangqiRating.findMany(args)
  }
  chessRating_findMany<T extends Prisma.ChessRatingFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.ChessRatingFindManyArgs>) {
    return this.db.chessRating.findMany(args)
  }
  chessSeasonRating_findMany<T extends Prisma.ChessSeasonRatingFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.ChessSeasonRatingFindManyArgs>) {
    return this.db.chessSeasonRating.findMany(args)
  }
  seasonRating_findMany<T extends Prisma.SeasonRatingFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.SeasonRatingFindManyArgs>
  ) {
    return this.db.seasonRating.findMany(args)
  }
  rating_findMany<T extends Prisma.RatingFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.RatingFindManyArgs>
  ) {
    return this.db.rating.findMany(args)
  }
  account_findMany<T extends Prisma.AccountFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindManyArgs>
  ) {
    return this.db.account.findMany(args)
  }
  season_findMany<T extends Prisma.SeasonFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.SeasonFindManyArgs>
  ) {
    return this.db.season.findMany(args)
  }
}
