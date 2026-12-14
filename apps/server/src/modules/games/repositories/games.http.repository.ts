import { type Prisma, type PrismaClient } from '@prisma/client'
export class GamesHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  platformConfig_findUnique<T extends Prisma.PlatformConfigFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.PlatformConfigFindUniqueArgs>
  ) {
    return this.db.platformConfig.findUnique(args)
  }
}
