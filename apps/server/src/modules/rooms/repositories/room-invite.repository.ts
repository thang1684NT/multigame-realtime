import type { Prisma, PrismaClient } from '@prisma/client'
export class RoomInviteRepository {
  constructor(private readonly db: PrismaClient | Prisma.TransactionClient) {}
  friendshipCount<T extends Prisma.FriendshipCountArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipCountArgs>
  ) {
    return this.db.friendship.count(args)
  }
  friendshipFindUnique<T extends Prisma.FriendshipFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.FriendshipFindUniqueArgs>
  ) {
    return this.db.friendship.findUnique(args)
  }
  accountFindUnique<T extends Prisma.AccountFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.AccountFindUniqueArgs>
  ) {
    return this.db.account.findUnique(args)
  }
  roomInviteFindUnique<T extends Prisma.RoomInviteFindUniqueArgs>(
    args: Prisma.SelectSubset<T, Prisma.RoomInviteFindUniqueArgs>
  ) {
    return this.db.roomInvite.findUnique(args)
  }
  liveRoomUpsert<T extends Prisma.LiveRoomUpsertArgs>(
    args: Prisma.SelectSubset<T, Prisma.LiveRoomUpsertArgs>
  ) {
    return this.db.liveRoom.upsert(args)
  }
  roomInviteUpdateMany<T extends Prisma.RoomInviteUpdateManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.RoomInviteUpdateManyArgs>
  ) {
    return this.db.roomInvite.updateMany(args)
  }
  roomInviteFindUniqueOrThrow<T extends Prisma.RoomInviteFindUniqueOrThrowArgs>(
    args: Prisma.SelectSubset<T, Prisma.RoomInviteFindUniqueOrThrowArgs>
  ) {
    return this.db.roomInvite.findUniqueOrThrow(args)
  }
  roomInviteCreate<T extends Prisma.RoomInviteCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.RoomInviteCreateArgs>
  ) {
    return this.db.roomInvite.create(args)
  }
  notificationCreate<T extends Prisma.NotificationCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.NotificationCreateArgs>
  ) {
    return this.db.notification.create(args)
  }
  roomInviteFindMany<T extends Prisma.RoomInviteFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.RoomInviteFindManyArgs>
  ) {
    return this.db.roomInvite.findMany(args)
  }
  async transaction<T>(action: (repository: RoomInviteRepository) => Promise<T>): Promise<T> {
    if (!('$transaction' in this.db)) return action(this)
    return this.db.$transaction((tx) => action(new RoomInviteRepository(tx)))
  }
}
