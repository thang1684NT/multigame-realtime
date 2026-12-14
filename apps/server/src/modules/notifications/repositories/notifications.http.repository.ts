import { type Prisma, type PrismaClient } from '@prisma/client'
export class NotificationsHttpRepository {
  constructor(private readonly db: PrismaClient) {}
  notification_findMany<T extends Prisma.NotificationFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.NotificationFindManyArgs>
  ) {
    return this.db.notification.findMany(args)
  }
  notification_updateMany<T extends Prisma.NotificationUpdateManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.NotificationUpdateManyArgs>
  ) {
    return this.db.notification.updateMany(args)
  }
}
