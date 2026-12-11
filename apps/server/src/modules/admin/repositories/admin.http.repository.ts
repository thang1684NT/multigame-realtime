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
  account_count<T extends Prisma.AccountCountArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountCountArgs>
  ) {
    return this.db.account.count(args)
  }
  matchRecord_count<T extends Prisma.MatchRecordCountArgs>(
    args: Prisma.SelectSubset<T, Prisma.MatchRecordCountArgs>
  ) {
    return this.db.matchRecord.count(args)
  }
  report_findMany<T extends Prisma.ReportFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.ReportFindManyArgs>
  ) {
    return this.db.report.findMany(args)
  }
  auditLog_findMany<T extends Prisma.AuditLogFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.AuditLogFindManyArgs>
  ) {
    return this.db.auditLog.findMany(args)
  }
  platformConfig_findMany<T extends Prisma.PlatformConfigFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.PlatformConfigFindManyArgs>
  ) {
    return this.db.platformConfig.findMany(args)
  }
  report_update<T extends Prisma.ReportUpdateArgs>(
    args: Prisma.SelectSubset<T, Prisma.ReportUpdateArgs>
  ) {
    return this.db.report.update(args)
  }
  auditLog_create<T extends Prisma.AuditLogCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.AuditLogCreateArgs>
  ) {
    return this.db.auditLog.create(args)
  }
  chatMessage_findUnique<T extends Prisma.ChatMessageFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.ChatMessageFindUniqueArgs>
  ) {
    return this.db.chatMessage.findUnique(args)
  }
  chatMessage_update<T extends Prisma.ChatMessageUpdateArgs>(
    args: Prisma.SelectSubset<T, Prisma.ChatMessageUpdateArgs>
  ) {
    return this.db.chatMessage.update(args)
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
  season_count<T extends Prisma.SeasonCountArgs>(
    args: Prisma.SelectSubset<T, Prisma.SeasonCountArgs>
  ) {
    return this.db.season.count(args)
  }
  season_create<T extends Prisma.SeasonCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.SeasonCreateArgs>
  ) {
    return this.db.season.create(args)
  }
  platformConfig_upsert<T extends Prisma.PlatformConfigUpsertArgs>(
    args: Prisma.SelectSubset<T, Prisma.PlatformConfigUpsertArgs>
  ) {
    return this.db.platformConfig.upsert(args)
  }
}
