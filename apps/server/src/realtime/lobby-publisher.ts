import { randomUUID } from 'node:crypto'
import type { LobbyDelta, LobbySnapshot, PublicRoomSummary } from '@multigame/contracts'
import type { Server, Socket } from 'socket.io'
import type { LobbyStore } from '../modules/rooms/services/room.service.js'
import { afterRoomCommit } from './room-runtime.js'
import { sendAck } from './events/ack.js'

const channel = '__lobby_subscribers'
const publishers = new WeakMap<LobbyStore, LobbyPublisher>()

/** Public room summaries only; gameplay packets never wait for the lobby batch. */
export class LobbyPublisher {
  private readonly epoch = randomUUID()
  private sequence = 0
  private published: Map<string, string>
  private timer?: ReturnType<typeof setTimeout>
  private changedAt = 0
  private stopped = false
  readonly batchMs: number

  constructor(private readonly io: Server, private readonly store: LobbyStore, batchMs = Number(process.env.LOBBY_BATCH_MS ?? 250)) {
    this.batchMs = Number.isInteger(batchMs) && batchMs >= 200 && batchMs <= 500 ? batchMs : 250
    this.published = this.signatures(store.listPublicRooms())
    io.on('connection', socket => this.attach(socket))
    io.httpServer?.once('close', () => this.stop())
  }

  private signatures(rooms: PublicRoomSummary[]) {
    return new Map(rooms.map(room => [room.code, JSON.stringify(room)]))
  }

  markChanged() {
    afterRoomCommit(() => {
      if (this.stopped || this.timer) return
      this.changedAt = Date.now()
      this.timer = setTimeout(() => this.flush(), this.batchMs)
      this.timer.unref()
    })
  }

  flush() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    if (this.stopped) return
    // Read committed summaries once per batch. Subscriptions still get a live snapshot.
    const rooms = this.store.listPublicRooms()
    const latest = this.signatures(rooms)
    const upsert = rooms.filter(room => latest.get(room.code) !== this.published.get(room.code))
    const removed = [...this.published.keys()].filter(code => !latest.has(code))
    if (!upsert.length && !removed.length) return
    const delta: LobbyDelta = {
      epoch: this.epoch, previousSequence: this.sequence, sequence: ++this.sequence,
      upsert, removed, serverTime: Date.now(), coalescedMs: Date.now() - this.changedAt
    }
    this.published = latest
    this.io.to(channel).emit('lobby:delta', delta)
  }

  snapshot(): LobbySnapshot {
    return { epoch: this.epoch, sequence: this.sequence, rooms: this.store.listPublicRooms(), serverTime: Date.now() }
  }

  private attach(socket: Socket) {
    socket.on('lobby:subscribe', (payload?: unknown, ack?: unknown) => {
      // Default local Socket.IO adapter joins synchronously. No await can open a
      // gap between joining and reading this committed snapshot/sequence.
      void socket.join(channel)
      const snapshot = this.snapshot()
      socket.emit('lobby:snapshot', snapshot)
      sendAck(typeof payload === 'function' ? payload : ack, { ok: true, ...snapshot })
    })
    socket.on('lobby:unsubscribe', (payload?: unknown, ack?: unknown) => {
      void socket.leave(channel)
      sendAck(typeof payload === 'function' ? payload : ack, { ok: true })
    })
  }

  stop() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
  }
}

export function getLobbyPublisher(io: Server, store: LobbyStore) {
  let publisher = publishers.get(store)
  if (!publisher) { publisher = new LobbyPublisher(io, store); publishers.set(store, publisher) }
  return publisher
}
