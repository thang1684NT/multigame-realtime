import { Prisma, type PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import type { ChatRepository } from '../../modules/chat/repositories/chat.repository.js'
import { outcome, persistMatch } from '../../modules/games/services/match-result.service.js'
import { updateMatchScore } from '../../modules/games/services/match-score.service.js'
import {
  LobbyStore,
  serializeRoomForSocket,
  type ActiveRoom
} from '../../modules/rooms/services/room.service.js'
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
export async function createSnapshotAdapter(context: {
  io: Server
  store: LobbyStore
  prisma: PrismaClient
  chat: ChatRepository
  snapshotKey: string
  disconnected: Map<string, number>
  recorded: Set<string>
}) {
  const { io, store, prisma, chat, snapshotKey, disconnected, recorded } = context
  let saving = Promise.resolve(),
    stopped = false
  const savedMessages = new Set<string>()
  const old = await prisma.runtimeSnapshot.findUnique({ where: { id: snapshotKey } })
  if (old && Array.isArray(old.state)) {
    store.importState(old.state as unknown as ActiveRoom[])
    const hidden = await prisma.chatMessage.findMany({
      where: {
        roomId: {
          in: store
            .allRooms()
            .map((room) => room.id)
            .filter((id): id is string => Boolean(id))
        },
        deletedAt: { not: null }
      },
      select: { id: true }
    })
    const ids = new Set(hidden.map((message) => message.id))
    for (const room of store.allRooms())
      room.messages = room.messages.filter((message) => !ids.has(message.id))
    for (const room of store.allRooms())
      if (room.settings?.mode === 'RANKED' && room.matchId && !outcome(room)) {
        const match = await prisma.matchRecord.findUnique({ where: { id: room.matchId } })
        if (match?.status === 'FINISHED')
          store.systemMessage(room, 'Ván trước đã có kết quả; xem Lịch sử trận để kiểm tra.')
        else {
          await persistMatch(prisma, room)
          await prisma.matchRecord.updateMany({
            where: { id: room.matchId, status: 'IN_GAME' },
            data: {
              status: 'ABORTED',
              endedAt: new Date(),
              result: { reason: 'SERVER_RESTART', winners: [], draw: true }
            }
          })
          store.systemMessage(
            room,
            'Server khởi động lại: ván Ranked được hủy và không thay đổi Elo.'
          )
        }
        room.status = 'WAITING'
        room.caroState = null
        room.chessState = null
        room.xiangqiState = null
        room.pictionaryState = null
        room.matchId = undefined
      }
    for (const room of store.allRooms())
      for (const player of [...room.players, ...(room.spectators ?? [])])
        if (!player.isBot) disconnected.set(player.socketId, Date.now() + 60_000)
  }
  const publish = (room: ActiveRoom) => {
    updateMatchScore(room)
    room.version = (room.version ?? 0) + 1
    for (const player of [...room.players, ...(room.spectators ?? [])])
      io.to(player.socketId).emit('room:updated', serializeRoomForSocket(room, player.socketId))
    io.emit('lobby:rooms', store.listPublicRooms())
  }
  let revision = 0,
    writing = false
  let pending: { rooms: ActiveRoom[]; revision: number } | null = null
  const finishedPending = new Map<string, ActiveRoom>()
  const waiters: Array<{ revision: number; resolve: () => void }> = []
  const capture = () => {
    if (stopped) return saving
    const target = ++revision
    const rooms = store.exportState()
    for (const room of rooms)
      if (room.matchId && outcome(room) && !recorded.has(room.matchId))
        finishedPending.set(room.matchId, structuredClone(room))
    pending = { rooms, revision: target }
    const completion = new Promise<void>((resolve) => waiters.push({ revision: target, resolve }))
    if (!writing) {
      writing = true
      saving = (async () => {
        try {
          while (pending) {
            const current = pending
            pending = null
            const snapshot = structuredClone(current.rooms)
            await prisma.runtimeSnapshot.upsert({
              where: { id: snapshotKey },
              update: { state: json(snapshot) },
              create: { id: snapshotKey, state: json(snapshot) }
            })
            const toPersist = new Map(
              snapshot.filter((room) => room.matchId).map((room) => [room.matchId!, room])
            )
            for (const [id, room] of finishedPending) toPersist.set(id, room)
            for (const room of toPersist.values())
              if (!recorded.has(room.matchId!)) {
                await persistMatch(prisma, room)
                if (outcome(room)) {
                  recorded.add(room.matchId!)
                  finishedPending.delete(room.matchId!)
                }
              }
            for (const room of snapshot)
              for (const message of room.messages)
                if (!savedMessages.has(message.id)) {
                  await chat.save(room, message, message.id)
                  savedMessages.add(message.id)
                }
            if (savedMessages.size > 20000) savedMessages.clear()
            for (let i = waiters.length - 1; i >= 0; i--)
              if (waiters[i].revision <= current.revision) {
                waiters[i].resolve()
                waiters.splice(i, 1)
              }
          }
        } catch {
          console.error('Persistence unavailable; background retry pending. Credentials redacted.')
          for (const waiter of waiters.splice(0)) waiter.resolve()
        } finally {
          writing = false
        }
      })()
    }
    return completion
  }

  return {
    capture,
    publish,
    stop: async () => {
      await capture()
      stopped = true
      await saving
    }
  }
}
