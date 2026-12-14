import { type Prisma, type PrismaClient } from '@prisma/client'
export class AdminHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  account_findUnique<T extends Prisma.AccountFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindUniqueArgs>
  ) {
    return this.db.account.findUnique(args)
  }
  chatMessage_findFirst<T extends Prisma.ChatMessageFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.ChatMessageFindFirstArgs>
  ) {
    return this.db.chatMessage.findFirst(args)
  }
  report_create<T extends Prisma.ReportCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.ReportCreateArgs>
  ) {
    return this.db.report.create(args)
  }
}
