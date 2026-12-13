import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { persistMatch } from '../../games/services/match-result.service.js'
import type { ActiveRoom, LobbyStore } from './room.service.js'
import { afterRoomCommit, roomCommandActive, type RoomRuntime } from '../../../realtime/room-runtime.js'

/** After a ranked pairing is found, humans have this long to press ready before the match is cancelled. Bots are auto-ready. */
export const RANKED_READY_WINDOW_MS = 15000
const cancellations = new WeakMap<object, Map<string, number>>()
export function matchmakingCancelEpoch(queue: object, accountId: string) { return cancellations.get(queue)?.get(accountId) ?? 0 }
export function markMatchmakingCancelled(queue: object, accountId: string) {
  let epochs = cancellations.get(queue)
  if (!epochs) { epochs = new Map(); cancellations.set(queue, epochs) }
  epochs.set(accountId, (epochs.get(accountId) ?? 0) + 1)
  // Cancellation metadata has the same bounded lifetime as the matchmaking service.
  if (epochs.size > 10000) epochs.delete(epochs.keys().next().value!)
}

/** Internal retries retain their action ID so a lost commit receipt never applies a pairing twice. */
export async function runMatchmakingCommand<T>(runtime: RoomRuntime | undefined, input: Parameters<RoomRuntime['run']>[0], work: () => T | Promise<T>): Promise<T> {
  if (!runtime) return work()
  for (let attempt = 0; ; attempt++) {
    try { return await runtime.run(input, work) }
    catch (error) {
      if (attempt >= 2 || !error || typeof error !== 'object' || !('code' in error) || error.code !== 'COMMIT_UNCERTAIN') throw error
    }
  }
}

export type RankedReadyContext = {
  io: Server
  store: LobbyStore
  prisma: PrismaClient
  publish: (room: ActiveRoom) => void
  capture?: () => Promise<void>
}

export type ExpiredReadyMember = {
  socketId: string
  accountId?: string
  ready: boolean
  isBot: boolean
  rating?: number
  placementPlayed?: number
}

export function armRankedReadyWindow(room: ActiveRoom) {
  room.readyDeadlineAt = Date.now() + RANKED_READY_WINDOW_MS
}

/** Starts the match once every human pressed ready inside the window. */
export async function tryStartPendingRanked(context: RankedReadyContext, room: ActiveRoom): Promise<boolean> {
  if (!room.readyDeadlineAt || Date.now() >= room.readyDeadlineAt || room.matchId || room.players.length < 2) return false
  if (!room.players.every(player => (player.ready || player.isBot) && player.connected !== false)) return false
  room.readyDeadlineAt = undefined
  const started = context.store.startGame({ socketId: room.hostSocketId, code: room.code })
  if (!started.ok) throw new Error(started.error)
  if (roomCommandActive()) {
    const projection = structuredClone(room)
    afterRoomCommit(() => persistMatch(context.prisma, projection))
  } else await persistMatch(context.prisma, room)
  context.store.systemMessage(room, 'Tất cả đã sẵn sàng. Ván xếp hạng bắt đầu!')
  context.publish(room)
  if (!roomCommandActive()) await context.capture?.()
  return true
}

/**
 * Cancels a pairing whose accept window elapsed. Humans who pressed ready are handed to
 * `requeue` (the owning matchmaking service puts them back in the queue); everyone else
 * is removed from the room. No match record exists yet, so no Elo is touched.
 */
export function expirePendingRanked(context: Pick<RankedReadyContext, 'io' | 'store'>, room: ActiveRoom, requeue: (member: ExpiredReadyMember) => void): boolean {
  if (!room.readyDeadlineAt || room.matchId || Date.now() < room.readyDeadlineAt) return false
  room.readyDeadlineAt = undefined
  const members: ExpiredReadyMember[] = room.players.map(player => ({
    socketId: player.socketId,
    accountId: player.accountId,
    ready: Boolean(player.ready),
    isBot: Boolean(player.isBot),
    rating: player.rating,
    placementPlayed: player.placementPlayed
  }))
  context.store.systemMessage(room, 'Hết thời gian xác nhận. Trận xếp hạng bị huỷ ghép.')
  for (const member of members) {
    if (!member.isBot) {
      context.io.to(member.socketId).emit('room:kicked', {
        reason: member.ready
          ? 'Đối thủ không xác nhận kịp trong 15 giây. Bạn đã được xếp hàng tìm trận lại.'
          : 'Bạn không bấm Sẵn sàng trong 15 giây nên trận xếp hạng đã bị huỷ.'
      })
    }
    void context.io.sockets.sockets.get(member.socketId)?.leave(room.code)
    context.store.leaveRoom(member.socketId)
    if (!member.isBot && member.ready) afterRoomCommit(() => requeue(member))
  }
  return true
}
