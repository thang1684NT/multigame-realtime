import { type Prisma, type PrismaClient } from '@prisma/client'
export class MatchHistoryHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  matchRecord_findUnique<T extends Prisma.MatchRecordFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.MatchRecordFindUniqueArgs>
  ) {
    return this.db.matchRecord.findUnique(args)
  }
  matchParticipant_findUnique<T extends Prisma.MatchParticipantFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.MatchParticipantFindUniqueArgs>
  ) {
    return this.db.matchParticipant.findUnique(args)
  }
}
