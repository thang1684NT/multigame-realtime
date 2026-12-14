import { Prisma, type PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import type { ChatRepository } from '../../modules/chat/repositories/chat.repository.js'
import { outcome, persistMatch } from '../../modules/games/services/match-result.service.js'
import { updateMatchScore } from '../../modules/games/services/match-score.service.js'
import { LobbyStore, serializeRoomForSocket, type ActiveRoom } from '../../modules/rooms/services/room.service.js'
import { afterRoomCommit, deferredIo, roomCommandActive, RoomRuntime } from '../room-runtime.js'
import { getLobbyPublisher } from '../lobby-publisher.js'
import { realtimeMetrics } from '../../infrastructure/observability/realtime.metrics.js'
const json = (value: unknown) => JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue
export async function createSnapshotAdapter(context: {
  io: Server; store: LobbyStore; prisma: PrismaClient; chat: ChatRepository; snapshotKey: string
  disconnected: Map<string, number>; recorded: Set<string>
}) {
  const { store, prisma, chat, snapshotKey, disconnected, recorded } = context
  const io = deferredIo(context.io)
  const lobby = getLobbyPublisher(context.io, store)
  let stopped = false, stopping: Promise<void> | undefined
  const dirty = new Set<string>(), messageIds = new Map<string, Set<string>>()
  const versions = new Map<string, number>()
  const runtime = new RoomRuntime(store, prisma, snapshotKey, code => dirty.add(code), recorded)
  const old = await prisma.runtimeSnapshot.findUnique({ where: { id: snapshotKey } })
  if (old && Array.isArray(old.state)) store.importState(old.state as unknown as ActiveRoom[])
  await runtime.restore()
  lobby.markChanged()
  // Import legacy snapshots once; later recovery uses room checkpoints and exact event deltas.
  for (const room of store.allRooms()) {
    if (!runtime.sequence(room.code)) {
      await prisma.roomCheckpoint.upsert({ where: { namespace_roomCode: { namespace: snapshotKey, roomCode: room.code } },
        create: { namespace: snapshotKey, roomCode: room.code, sequence: 0, state: json(store.exportRoom(room.code)) }, update: {} })
    }
    versions.set(room.code, room.version ?? 0)
  }
  if (store.allRooms().length) {
    const hidden = await prisma.chatMessage.findMany({ where: { roomId: { in: store.allRooms().flatMap(room => room.id ? [room.id] : []) }, deletedAt: { not: null } }, select: { id: true } })
    const ids = new Set(hidden.map(message => message.id))
    for (const room of store.allRooms()) {
      room.messages = room.messages.filter(message => !ids.has(message.id))
      if (room.settings?.mode === 'RANKED' && room.matchId && !outcome(room)) {
        const match = await prisma.matchRecord.findUnique({ where: { id: room.matchId } })
        if (match?.status !== 'FINISHED') {
          await persistMatch(prisma, room)
          await prisma.matchRecord.updateMany({ where: { id: room.matchId, status: 'IN_GAME' }, data: { status: 'ABORTED', endedAt: new Date(), result: { reason: 'SERVER_RESTART', winners: [], draw: true } } })
          store.systemMessage(room, 'Server khởi động lại: ván Ranked được hủy và không thay đổi Elo.')
        }
        room.status = 'WAITING'; room.caroState = null; room.chessState = null; room.xiangqiState = null; room.pictionaryState = null; room.matchId = undefined
        room.unoState = null
        delete room.unoDepartedPlayers
        dirty.add(room.code)
      }
      for (const player of [...room.players, ...(room.spectators ?? [])]) if (!player.isBot) {
        player.connected = false; disconnected.set(player.socketId, Date.now() + 60_000)
      }
    }
  }
  const publish = (room: ActiveRoom) => {
    const end = realtimeMetrics.time('serialize_send', { game: room.game })
    updateMatchScore(room); room.version = (room.version ?? 0) + 1
    for (const player of [...room.players, ...(room.spectators ?? [])])
      io.to(player.socketId).emit('room:updated', serializeRoomForSocket(room, player.socketId))
    lobby.markChanged()
    afterRoomCommit(() => { dirty.add(room.code) })
    end()
  }
  let writing: Promise<void> | undefined
  const flush = () => {
    if (writing) return writing
    writing = (async () => {
      for (const code of [...dirty]) {
        dirty.delete(code)
        const state = store.exportRoom(code), sequence = runtime.sequence(code)
        const end = realtimeMetrics.time('checkpoint', { game: state?.game })
        let saved = false
        for (let attempt = 0; attempt < 3 && !saved; attempt++) {
          try {
            const key = { namespace: snapshotKey, roomCode: code }
            const data = { sequence, state: json(state) }
            // Most checkpoints already exist. Compare the sequence in the write itself
            // so a late flush can never replace a newer state.
            const updated = await prisma.roomCheckpoint.updateMany({ where: { ...key, sequence: { lte: sequence } }, data })
            if (!updated.count) await prisma.roomCheckpoint.upsert({
              where: { namespace_roomCode: key }, create: { ...key, ...data }, update: {}, select: { sequence: true }
            })
            realtimeMetrics.count('checkpoint_bytes', Buffer.byteLength(JSON.stringify(state)))
            if (state) {
              if (state.matchId && outcome(state) && !recorded.has(state.matchId)) {
                if (state.virtualRoom) await runtime.recordVirtualMatch(state)
                else await persistMatch(prisma, state)
                recorded.add(state.matchId)
              }
              let ids = messageIds.get(code)
              if (!ids) { ids = new Set(); messageIds.set(code, ids) }
              for (const message of state.messages) if (!ids.has(message.id)) { await chat.save(state, message, message.id); ids.add(message.id) }
              // Room history is bounded, so retain only the IDs still eligible for scanning.
              messageIds.set(code, new Set(state.messages.map(message => message.id)))
              versions.set(code, state.version ?? 0)
            } else { versions.delete(code); messageIds.delete(code) }
            saved = true
          } catch { realtimeMetrics.count('scheduler_error') }
        }
        if (!saved) { dirty.add(code); console.error('Room checkpoint failed after 3 attempts; queued for next flush.') }
        end()
      }
    })().finally(() => { writing = undefined })
    return writing
  }
  const capture = () => {
    if (stopped) return Promise.resolve()
    if (roomCommandActive()) { afterRoomCommit(() => capture()); return Promise.resolve() }
    for (const room of store.allRooms()) if (versions.get(room.code) !== (room.version ?? 0)) dirty.add(room.code)
    for (const code of versions.keys()) if (!store.getRoom(code)) dirty.add(code)
    return flush()
  }
  const timer = setInterval(() => { void flush() }, 250)
  timer.unref()
  return { runtime, capture, publish, flush, stop: () => {
    if (stopping) return stopping
    stopping = (async () => {
      clearInterval(timer); await runtime.stop(); await capture(); stopped = true
      for (let attempt = 0; attempt < 4 && (dirty.size || writing); attempt++) await flush()
      if (dirty.size) throw new Error('Unsaved room checkpoints remain; durable events are retained.')
    })()
    return stopping
  } }
}
