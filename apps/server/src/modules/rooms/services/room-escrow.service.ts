import { AsyncLocalStorage } from 'node:async_hooks'
import type { Prisma, PrismaClient } from '@prisma/client'
import { serialTransaction } from '../../../shared/database/transaction.js'
import { PublicError } from '../../../shared/errors/public.error.js'
import { autoEscrowRoom, XuService } from '../../xu/xu.service.js'
import { XU_DEFAULT_STAKE } from '../../xu/xu.constants.js'
import { waitingStakeId, xuStakeRequired, type ActiveRoom, type LobbyStore } from './room.service.js'

type Write = (tx: Prisma.TransactionClient) => Promise<void>
export const roomWrites = new AsyncLocalStorage<Write[]>()

/** The room runtime executes these writes before committing the draft and its events. */
export async function writeWithRoom(db: PrismaClient, write: Write) {
  const writes = roomWrites.getStore()
  if (writes) writes.push(write)
  else await serialTransaction(db, write)
}

/** Service calls outside a socket command also need an isolated admission draft. */
export async function withAdmissionDraft<T>(db: PrismaClient, store: LobbyStore, socketId: string, destination: string, admit: () => Promise<T>) {
  if (roomWrites.getStore()) return admit()
  const source = store.getSocketRoomCode(socketId)
  const codes = source && source !== destination ? [source, destination] : [destination]
  const previous = source ? store.exportRoom(source) : null
  const writes: Write[] = []
  return store.withDraft(codes, async () => {
    const result = await roomWrites.run(writes, admit)
    const release = previous && releaseWaitingStake(previous, store.getRoom(previous.code))
    if (release) writes.unshift(release)
    await serialTransaction(db, async tx => { for (const write of writes) await write(tx) })
    for (const code of codes) store.commitRoom(code, store.exportRoom(code))
    return result
  })
}

/** Prepare the public draft now. The private escrow ID is assigned before event serialization. */
export async function fundRoom(db: PrismaClient, room: ActiveRoom) {
  if (!xuStakeRequired(room) || room.xuLocked) return
  const ids = room.players.flatMap(player => !player.isBot && player.accountId ? [player.accountId] : [])
  room.xuLocked = true
  if (room.settings) room.settings.xuAcceptedBy = ids
  await writeWithRoom(db, async tx => {
    const held = await autoEscrowRoom(tx, room)
    if (held?.status !== 'HELD') throw new PublicError(409, 'STAKE_REQUIRED', 'Chưa đủ lượt đặt Xu.')
    await assertWaitingStake(tx, held.stakeId, room)
    room.xuStakeId = held.stakeId
  })
}

export async function fundRoomSide(db: PrismaClient, room: ActiveRoom, actorId: string) {
  if (room.players.some(player => player.isBot)) return fundRoom(db, room)
  const accepted = new Set(room.settings?.xuAcceptedBy)
  accepted.add(actorId)
  if (room.settings) room.settings.xuAcceptedBy = [...accepted]
  room.xuLocked = accepted.size === 2
  await writeWithRoom(db, async tx => {
    const result = await new XuService(tx).acceptStake({
      roomCode: room.code, game: room.game, stake: room.settings?.xuStake ?? XU_DEFAULT_STAKE,
      playerIds: [room.players[0].accountId!, room.players[1].accountId!], actorId
    })
    if (result.acceptedAccountIds.length !== accepted.size || result.acceptedAccountIds.some(id => !accepted.has(id)))
      throw new PublicError(409, 'STAKE_CHANGED', 'Lượt đặt Xu đã thay đổi. Hãy hủy lượt đặt cũ rồi đặt lại.')
    await assertWaitingStake(tx, result.stakeId, room)
    room.xuStakeId = result.stakeId
  })
}

// A previous result may still be settling outside the room queue. Never reuse its pot.
async function assertWaitingStake(tx: Prisma.TransactionClient, id: string, room: ActiveRoom) {
  const available = await tx.matchStake.findFirst({ where: { id, roomCode: room.code, game: room.game, matchId: null }, select: { id: true } })
  if (!available) throw new PublicError(409, 'STAKE_IN_MATCH', 'Lượt đặt Xu đang được xử lý. Vui lòng thử lại.')
}

/** Release only unconsumed holds. A reconnect changes socket IDs but keeps the same escrow. */
export function releaseWaitingStake(before: ActiveRoom, after?: ActiveRoom): Write | undefined {
  const id = waitingStakeId(before)
  if (!id || after?.xuStakeId === id) return
  return async tx => { await new XuService(tx).cancelStake(id) }
}

export async function bindMatchStake(tx: Prisma.TransactionClient, room: ActiveRoom) {
  if (!room.matchId || !room.xuStakeId) throw new PublicError(409, 'STAKE_REQUIRED', 'Chưa đủ lượt đặt Xu.')
  const humans = room.players.filter(player => !player.isBot)
  const players = humans.length === 2
    ? { playerAId: humans[0].accountId, playerBId: humans[1].accountId }
    : { playerAId: humans[0].accountId, systemEntries: { some: { kind: 'BOT_STAKE_FUND' } } }
  const bound = await tx.matchStake.updateMany({
    where: { id: room.xuStakeId, roomCode: room.code, game: room.game, stake: room.settings?.xuStake,
      status: 'HELD', matchId: null, ...players },
    data: { matchId: room.matchId }
  })
  if (!bound.count) throw new PublicError(409, 'STAKE_CHANGED', 'Lượt đặt Xu đã thay đổi. Hãy đặt lại trước khi bắt đầu.')
}
