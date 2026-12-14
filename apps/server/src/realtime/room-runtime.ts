import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma, type PrismaClient } from '@prisma/client'
import type { Socket } from 'socket.io'
import { LobbyStore, xuStakeRequired, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import { bindMatchStake, releaseWaitingStake, roomWrites } from '../modules/rooms/services/room-escrow.service.js'
import { serialTransaction } from '../shared/database/transaction.js'
import { PublicError } from '../shared/errors/public.error.js'
import { realtimeMetrics } from '../infrastructure/observability/realtime.metrics.js'
import { outcome, persistMatch } from '../modules/games/services/match-result.service.js'
import { XuService } from '../modules/xu/xu.service.js'

export type RoomState = ReturnType<LobbyStore['exportRoom']>
export type StatePatch = { path: string[]; value?: unknown; remove?: true }
const clean = (value: unknown) => JSON.parse(JSON.stringify(value ?? null))
const json = (value: unknown) => clean(value) as Prisma.InputJsonValue
const effects = new AsyncLocalStorage<Array<() => unknown>>()
export function afterRoomCommit(work: () => unknown) {
  const pending = effects.getStore()
  if (pending) pending.push(work)
  else work()
}
export function roomCommandActive() { return Boolean(effects.getStore()) }
const membershipWrapped = new WeakSet<Socket>()
export function deferRoomMembership(socket: Socket) {
  if (membershipWrapped.has(socket)) return
  membershipWrapped.add(socket)
  const join = socket.join.bind(socket), leave = socket.leave.bind(socket), emit = socket.emit.bind(socket)
  socket.emit = ((...args: unknown[]) => {
    if (!roomCommandActive()) return Reflect.apply(emit, socket, args)
    const saved = clean(args) as unknown[]
    afterRoomCommit(() => Reflect.apply(emit, socket, saved))
    return true
  }) as typeof socket.emit
  socket.join = rooms => {
    if (!roomCommandActive()) return join(rooms)
    const saved = Array.isArray(rooms) ? [...rooms] : rooms
    afterRoomCommit(() => join(saved))
  }
  socket.leave = room => {
    if (!roomCommandActive()) return leave(room)
    afterRoomCommit(() => leave(room))
  }
}

type LeaveProjection = { room: ActiveRoom; abort: boolean; abortReason?: string }

/** A departure may finish a duel, leave a multiplayer round running, or dissolve a bot-only table. */
export function unoDepartureProjection(room: ActiveRoom, remaining?: ActiveRoom): LeaveProjection | undefined {
  if (outcome(room)) return { room: structuredClone(room), abort: false }
  if (!remaining) return { room: structuredClone(room), abort: true }
  return undefined
}
type LeaveResult = { __runtimeResult: 'room-command-v1' | 'room-leave-v1'; response: unknown; projection: LeaveProjection }
function leaveResult(value: unknown): value is LeaveResult {
  return Boolean(value && typeof value === 'object' && '__runtimeResult' in value &&
    (value.__runtimeResult === 'room-leave-v1' || value.__runtimeResult === 'room-command-v1'))
}
export async function persistRoomProjection(prisma: PrismaClient, value: unknown, runtime?: RoomRuntime) {
  if (!leaveResult(value)) return
  if (runtime && !value.projection.abort && value.projection.room.virtualRoom && outcome(value.projection.room)) {
    return runtime.recordVirtualMatch(value.projection.room)
  }
  await persistMatch(prisma, value.projection.room)
  if (value.projection.abort) {
    await prisma.matchRecord.updateMany({
      where: { id: value.projection.room.matchId, status: 'IN_GAME' },
      data: { status: 'ABORTED', endedAt: new Date(), result: { reason: value.projection.abortReason ?? 'PLAYER_LEFT', winners: [], draw: true } }
    })
    if (value.projection.room.xuStakeId) await new XuService(prisma).refundStake(value.projection.room.xuStakeId)
  }
  const projected = value.projection.room
  if (runtime && projected.ratingResults?.length) await runtime.run({ codes: [projected.code], actorId: 'projection:' + projected.code, event: 'match:ratings' }, () => {
    const current = runtime.store.getRoom(projected.code)
    if (!current || current.matchId !== projected.matchId) return
    current.ratingResults = projected.ratingResults!.map(result => {
      const original = projected.players.find(player => player.socketId === result.socketId)
      const member = current.players.find(player => original?.isBot ? player.botProfileId === original.botProfileId : player.accountId === original?.accountId)
      if (member && (current.game === 'CHESS' || current.game === 'UNO')) { member.rating = result.after; member.placementPlayed = result.placementPlayed }
      return { ...result, socketId: member?.socketId ?? result.socketId }
    })
  })
}
export function deferredIo<T extends object>(target: T): T {
  return new Proxy(target, { get(object, property) {
    const value = Reflect.get(object, property)
    if (typeof value !== 'function') return value
    if (property === 'emit') return (...args: unknown[]) => {
      const saved = clean(args) as unknown[]
      afterRoomCommit(() => Reflect.apply(value, object, saved)); return true
    }
    if (['to', 'in', 'except'].includes(String(property))) return (...args: unknown[]) => deferredIo(Reflect.apply(value, object, args))
    return value.bind(object)
  } })
}

export function stateDiff(before: unknown, after: unknown, path: string[] = []): StatePatch[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return []
  // A list that only grew (a stroke being drawn, moves, chat) is saved as its new entries, not rewritten whole.
  if (Array.isArray(before) && Array.isArray(after) && after.length > before.length &&
      before.every((item, index) => JSON.stringify(item) === JSON.stringify(after[index])))
    return after.slice(before.length).map((value, offset) => ({ path: [...path, String(before.length + offset)], value }))
  if (before && after && typeof before === 'object' && typeof after === 'object' &&
      Array.isArray(before) === Array.isArray(after) &&
      (!Array.isArray(before) || before.length === (after as unknown[]).length)) {
    const a = before as Record<string, unknown>, b = after as Record<string, unknown>
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key =>
      !(key in b) ? [{ path: [...path, key], remove: true as const }] : stateDiff(a[key], b[key], [...path, key]))
  }
  return [{ path, value: after }]
}
export function applyStatePatch<T>(before: T, patches: StatePatch[]): T {
  let state = structuredClone(before)
  for (const patch of patches) {
    if (!patch.path.length) { state = structuredClone(patch.value) as T; continue }
    let parent = state as unknown as Record<string, unknown>
    for (const key of patch.path.slice(0, -1)) parent = parent?.[key] as Record<string, unknown>
    // A delta only describes what changed; its parent branch may be gone (stale or pruned
    // chain). Skipping keeps replay deterministic instead of throwing on null parents.
    if (!parent || typeof parent !== 'object') continue
    const key = patch.path.at(-1)!
    if (patch.remove) delete parent[key]
    else parent[key] = structuredClone(patch.value)
  }
  return state
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]))
  return value
}

/** One owner per backend. Drafts remain invisible until the durable event transaction commits. */
export class RoomRuntime {
  private virtualResults = new Map<string, Promise<void>>()
  private tails = new Map<string, Promise<unknown>>()
  private sequences = new Map<string, number>()
  private stopped = false
  private pending = 0
  private queued = new Map<string, number>()
  private uncertainEffects = new Map<string, Array<() => unknown>>()
  private uncertain = new Map<string, { actorId: string; actionId: string; eventActionId: string; fingerprint: string; sequence: number }>()
  constructor(readonly store: LobbyStore, readonly prisma: PrismaClient, readonly namespace = 'main',
    private readonly dirty: (code: string, sequence: number) => void = () => {},
    private readonly recorded = new Set<string>()) {}

  // A move, the result scheduler and a checkpoint can observe the same terminal board.
  // Share only casual virtual results. Ranked rooms still need their rating projection.
  async recordVirtualMatch(room: ActiveRoom) {
    const id = room.matchId
    if (!id || !room.virtualRoom || room.settings?.mode !== 'CASUAL' || !outcome(room))
      throw new Error('Expected a finished virtual match.')
    if (this.recorded.has(id)) return
    const running = this.virtualResults.get(id)
    if (running) return running
    const write = persistMatch(this.prisma, room).then(() => {
      this.recorded.add(id)
      if (this.recorded.size > 10000) this.recorded.delete(this.recorded.values().next().value!)
    }).finally(() => this.virtualResults.delete(id))
    this.virtualResults.set(id, write)
    return write
  }

  async restore() {
    const checkpoints = await this.prisma.roomCheckpoint.findMany({ where: { namespace: this.namespace } })
    const states = new Map<string, RoomState>()
    for (const checkpoint of checkpoints) {
      states.set(checkpoint.roomCode, checkpoint.state as unknown as RoomState)
      this.sequences.set(checkpoint.roomCode, checkpoint.sequence)
    }
    // Only events after each room's checkpoint can change the restored state —
    // everything at/below the checkpoint sequence is already folded into it.
    // Loading the whole log (hundreds of MB over time) crashes the Prisma
    // engine on boot, so fetch per-room remainders and prune folded rows below.
    const orderBy = [{ roomCode: 'asc' }, { sequence: 'asc' }] as const
    const events = await this.prisma.roomEvent.findMany({
      where: { namespace: this.namespace, ...(checkpoints.length ? { roomCode: { notIn: checkpoints.map(checkpoint => checkpoint.roomCode) } } : {}) },
      orderBy: [...orderBy]
    })
    // Expired virtual rooms leave many small tombstones. Group their sequence filters
    // to avoid a network round-trip per historical room during startup.
    const batchSize = 100
    for (let i = 0; i < checkpoints.length; i += batchSize) {
      const batch = checkpoints.slice(i, i + batchSize)
      const rows = await this.prisma.roomEvent.findMany({
        where: { namespace: this.namespace, OR: batch.map(({ roomCode, sequence }) => ({ roomCode, sequence: { gt: sequence } })) },
        orderBy: [...orderBy]
      })
      events.push(...rows)
    }
    events.sort((a, b) => a.roomCode.localeCompare(b.roomCode) || a.sequence - b.sequence)
    // A room that is neither checkpointed nor present in memory has no base state: its
    // creation snapshot only lived in an event that has since been pruned. Replaying the
    // remaining deltas onto nothing would either corrupt the room or crash the whole boot,
    // so such a room is dropped from memory while its durable log is left untouched.
    const unrecoverable = new Set<string>()
    for (const event of events) {
      if (unrecoverable.has(event.roomCode)) continue
      const sequence = this.sequences.get(event.roomCode) ?? 0
      if (event.sequence <= sequence) continue
      if (event.sequence !== sequence + 1) throw new Error('Room event sequence gap.')
      const base = states.get(event.roomCode) ?? this.store.exportRoom(event.roomCode)
      const patches = event.delta as unknown as StatePatch[]
      // A delta starting with a root replacement carries the whole state, so a missing base
      // is still rebuildable; anything else cannot be replayed from nothing.
      if (!base && patches[0]?.path.length) {
        unrecoverable.add(event.roomCode)
        console.warn(`Room ${event.roomCode} has no checkpoint or snapshot; skipping its remaining durable events.`)
        continue
      }
      states.set(event.roomCode, applyStatePatch(base ?? null, patches))
      this.sequences.set(event.roomCode, event.sequence)
    }
    for (const [code, state] of states) this.store.commitRoom(code, state)
    // A process can stop after its event commit and before projecting a removed room's result.
    for (const event of events) await persistRoomProjection(this.prisma, event.response)
    try {
      for (let i = 0; i < checkpoints.length; i += batchSize) {
        const batch = checkpoints.slice(i, i + batchSize)
        await this.prisma.roomEvent.deleteMany({
          where: { namespace: this.namespace, OR: batch.map(({ roomCode, sequence }) => ({ roomCode, sequence: { lte: sequence } })) }
        })
      }
    } catch (error) {
      console.error('Failed to prune checkpointed room events during restore.', error)
    }
    return this.sequences
  }

  async run<T>(input: { codes: string[]; actorId: string; actorIds?: string[]; resolveCodes?: () => string[]; event: string; payload?: unknown; actionId?: string; expectedVersion?: number }, work: () => T | Promise<T>): Promise<T> {
    if (this.stopped) throw new Error('Room runtime stopped.')
    if (roomCommandActive()) return work()
    const retryCodes = input.actionId
      ? [...this.uncertain].filter(([, pending]) => pending.actorId === input.actorId && pending.actionId === input.actionId).map(([code]) => code)
      : []
    const keys = [...new Set([input.actorId, ...(input.actorIds ?? [])])].map(id => '@actor:' + id).sort()
    if (this.pending >= 10000 || keys.some(key => (this.queued.get(key) ?? 0) >= 128))
      throw new PublicError(429, 'ROOM_QUEUE_FULL', 'Hàng đợi thao tác đã đầy. Vui lòng thử lại.')
    this.pending++
    for (const key of keys) this.queued.set(key, (this.queued.get(key) ?? 0) + 1)
    const blockers = keys.map(key => this.tails.get(key)).filter(Boolean)
    const endWait = realtimeMetrics.time('room_queue', { event: input.event })
    const task = Promise.all(blockers).then(async () => {
      // Acquire actor ownership first, then resolve current memberships. Every caller
      // uses this order so reconnect and multi-account pairing cannot deadlock.
      input = { ...input, codes: [...new Set([...input.codes, ...retryCodes, ...(input.resolveCodes?.() ?? [])])] }
      const roomKeys = input.codes.map(code => '@room:' + code).sort()
      if (roomKeys.some(key => (this.queued.get(key) ?? 0) >= 128))
        throw new PublicError(429, 'ROOM_QUEUE_FULL', 'Hàng đợi phòng đã đầy. Vui lòng thử lại.')
      const waiting = roomKeys.map(key => this.tails.get(key)).filter(Boolean)
      let release!: () => void
      const held = new Promise<void>(resolve => { release = resolve })
      for (const key of roomKeys) { this.tails.set(key, held); this.queued.set(key, (this.queued.get(key) ?? 0) + 1) }
      try {
      await Promise.all(waiting)
      endWait()
      const actionId = input.actionId ?? randomUUID()
      const effectKey = input.actorId + ':' + actionId
      const fingerprint = createHash('sha256').update(JSON.stringify(canonical({ event: input.event, payload: input.payload ?? null }))).digest('hex')
      if (input.actionId) {
        const uncertain = [...this.uncertain].filter(([, pending]) => pending.actorId === input.actorId && pending.actionId === actionId)
        if (uncertain.some(([, pending]) => pending.fingerprint !== fingerprint))
          throw new PublicError(409, 'ACTION_ID_CONFLICT', 'Mã thao tác đã dùng với dữ liệu khác.')
        const previous = await this.prisma.roomEvent.findUnique({ where: { namespace_actorId_actionId: { namespace: this.namespace, actorId: input.actorId, actionId } } }).catch(error => {
          if (uncertain.length) throw new PublicError(503, 'COMMIT_UNCERTAIN', 'Chưa đọc lại được thao tác đang đồng bộ. Hãy thử lại cùng mã thao tác.')
          throw error
        })
        if (previous) {
          if (previous.fingerprint !== fingerprint) throw new PublicError(409, 'ACTION_ID_CONFLICT', 'Mã thao tác đã dùng với dữ liệu khác.')
          if (uncertain.length) {
            // One command may leave a room and enter another. Reconcile its entire atomic transaction.
            const committed = await this.prisma.roomEvent.findMany({ where: { namespace: this.namespace, actorId: input.actorId,
              actionId: { in: uncertain.map(([, pending]) => pending.eventActionId) } } }).catch(() => { throw new PublicError(503, 'COMMIT_UNCERTAIN', 'Chưa đọc lại đủ thao tác đang đồng bộ.') })
            if (committed.length !== uncertain.length || uncertain.some(([code, pending]) =>
              !committed.some(row => row.roomCode === code && row.sequence === pending.sequence && row.fingerprint === fingerprint)))
              throw new PublicError(503, 'COMMIT_UNCERTAIN', 'Chưa đồng bộ đủ thao tác đã lưu. Hãy thử lại.')
            for (const row of committed) {
              if ((this.sequences.get(row.roomCode) ?? 0) < row.sequence)
                this.store.commitRoom(row.roomCode, applyStatePatch(this.store.exportRoom(row.roomCode), row.delta as unknown as StatePatch[]))
              this.sequences.set(row.roomCode, row.sequence)
              this.uncertain.delete(row.roomCode)
              this.dirty(row.roomCode, row.sequence)
            }
            const committedEffects = this.uncertainEffects.get(effectKey) ?? []
            this.uncertainEffects.delete(effectKey)
            for (const effect of committedEffects) { try { await effect() } catch { /* sync repairs delivery */ } }
          }
          return previous.response as T
        }
        // An authoritative lookup found no committed event. The original action can safely retry;
        // its unique action/sequence constraints still guard a late storage completion.
        for (const [code] of uncertain) this.uncertain.delete(code)
        this.uncertainEffects.delete(effectKey)
      }
      if (input.codes.some(code => this.uncertain.has(code))) throw new PublicError(503, 'COMMIT_UNCERTAIN', 'Cần đồng bộ lại thao tác trước khi tiếp tục.')
      const first = this.store.getRoom(input.codes[0] ?? '')
      if (input.expectedVersion !== undefined && first?.version !== input.expectedVersion)
        throw new PublicError(409, 'VERSION_CONFLICT', 'Trạng thái đã thay đổi. Hãy đồng bộ lại.')
      const before = new Map(input.codes.map(code => [code, clean(this.store.exportRoom(code)) as RoomState]))
      const priorCodes = new Set(this.store.allRooms().map(room => room.code))
      const pending: Array<() => unknown> = []
      let result!: T
      let changes: Array<{ code: string; state: RoomState; delta: StatePatch[] }> = []
      await this.store.withDraft(input.codes, async () => {
        const writes: Array<(tx: Prisma.TransactionClient) => Promise<void>> = []
        result = await roomWrites.run(writes, () => effects.run(pending, work))
        const codes = new Set([...input.codes, ...this.store.allRooms().filter(room => !priorCodes.has(room.code)).map(room => room.code)])
        for (const code of codes) {
          const old = before.get(code), current = this.store.getRoom(code)
          const release = old && releaseWaitingStake(old, current)
          if (release) writes.unshift(release)
          if (current?.matchId && current.matchId !== old?.matchId && xuStakeRequired(current))
            writes.push(tx => bindMatchStake(tx, current))
        }
        const serverTime = new Date()
        const events = (db: Prisma.TransactionClient) => {
          changes = [...codes].map(code => {
            const state = clean(this.store.exportRoom(code)) as RoomState
            return { code, state, delta: stateDiff(before.get(code) ?? null, state) }
          }).filter(change => change.delta.length)
          return changes.map((change, index) => db.roomEvent.create({ data: {
            namespace: this.namespace, roomCode: change.code, sequence: (this.sequences.get(change.code) ?? 0) + 1,
            actorId: input.actorId, actionId: index === 0 ? actionId : actionId + ':' + index, fingerprint,
            event: input.event, serverTime, delta: json(change.delta), response: json(result)
          } }))
        }
        try {
          if (writes.length) {
            await serialTransaction(this.prisma, async tx => {
              for (const write of writes) await write(tx)
              for (const event of events(tx)) await event
            })
          } else {
            const batch = events(this.prisma)
            if (batch.length) await this.prisma.$transaction(batch)
          }
        } catch (error) {
          if (error instanceof PublicError) throw error
          if (!changes.length) throw new PublicError(503, 'ROOM_WRITE_FAILED', 'Không lưu được thay đổi phòng.')
          this.uncertainEffects.set(effectKey, pending)
          // A timeout can have committed: freeze affected rooms until action lookup or restart reconciles it.
          for (const [index, change] of changes.entries()) this.uncertain.set(change.code, {
            actorId: input.actorId, actionId, eventActionId: index === 0 ? actionId : actionId + ':' + index,
            fingerprint, sequence: (this.sequences.get(change.code) ?? 0) + 1
          })
          throw new PublicError(503, 'COMMIT_UNCERTAIN', 'Chưa xác nhận được lưu thao tác. Thử lại cùng mã thao tác.')
        }
      })
      for (const change of changes) {
        const sequence = (this.sequences.get(change.code) ?? 0) + 1
        this.sequences.set(change.code, sequence)
        this.store.commitRoom(change.code, change.state)
        this.dirty(change.code, sequence)
      }
      for (const effect of pending) { try { await effect() } catch { /* committed state remains authoritative; sync repairs delivery */ } }
      return result
      } finally {
        release()
        for (const key of roomKeys) {
          if (this.tails.get(key) === held) this.tails.delete(key)
          const count = (this.queued.get(key) ?? 1) - 1
          if (count) this.queued.set(key, count); else this.queued.delete(key)
        }
      }
    })
    const tail = task.then(() => {}, () => {})
    for (const key of keys) this.tails.set(key, tail)
    void tail.then(() => {
      this.pending--
      for (const key of keys) {
        if (this.tails.get(key) === tail) this.tails.delete(key)
        const count = (this.queued.get(key) ?? 1) - 1
        if (count) this.queued.set(key, count); else this.queued.delete(key)
      }
    })
    return task
  }
  sequence(code: string) { return this.sequences.get(code) ?? 0 }
  async stop() { this.stopped = true; await Promise.all(this.tails.values()) }
}

const listenerTails = new WeakMap<Socket, Promise<void>>()
const admissionCommands = new Set(['room:create', 'room:join', 'room:invite:respond', 'room:ready', 'room:configure',
  'room:bot', 'room:xu-configure', 'room:xu-accept', 'room:xu-cancel', 'game:start'])

/** Queue legacy handlers at registration too; platform attaches the runtime on connection. */
export function registerRoomListener<Args extends unknown[]>(socket: Socket, event: string, handler: (...args: Args) => unknown) {
  deferRoomMembership(socket)
  socket.on(event, (...args: unknown[]) => {
    const runtime = socket.data.roomRuntime as RoomRuntime | undefined
    if (!runtime || ['disconnect', 'chat:history', 'lobby:list', 'matchmaking:cancel', 'matchmaking:join'].includes(event)) return handler(...args as Args)
    const ackIndex = args.findIndex(value => typeof value === 'function')
    const ack = ackIndex < 0 ? undefined : args[ackIndex] as (response: unknown) => void
    const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>
    // Sync reads committed state and never increments the room version or writes a no-op event.
    if (event === 'state:sync') {
      void Promise.resolve(handler(...args as Args)).catch(error => ack?.({ ok: false, error: error instanceof Error ? error.message : 'Đồng bộ thất bại.' }))
      return
    }
    const resolveTarget = async () => {
      if (event !== 'room:invite:respond' || payload.action !== 'ACCEPT' || typeof payload.inviteId !== 'string') return undefined
      const invite = await runtime.prisma.roomInvite.findUnique({ where: { id: payload.inviteId }, select: { recipientId: true, room: { select: { code: true } } } })
      return invite && invite.recipientId === socket.data.session.accountId ? invite.room.code : undefined
    }
    const previousListener = listenerTails.get(socket) ?? Promise.resolve()
    const listener = previousListener.then(async () => {
      const targetCode = await resolveTarget()
      // Admission performs DB reads before the room command is queued. Re-read
      // current membership so its old room and the resolved destination both
      // receive a draft and share the same transaction/queue boundary.
      const code = runtime.store.getSocketRoomCode(socket.id)
      const codes = [...new Set([code, targetCode, typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : undefined].filter((value): value is string => Boolean(value)))]
      return runtime.run({ codes, resolveCodes: () => { const current = runtime.store.getSocketRoomCode(socket.id); return current ? [current] : [] }, event, actorId: socket.data.session.accountId, payload,
      actionId: typeof payload.clientActionId === 'string' ? payload.clientActionId : undefined,
      expectedVersion: typeof payload.expectedVersion === 'number' ? payload.expectedVersion : undefined }, async () => {
      let response: unknown = { ok: true }
      let projection: LeaveProjection | undefined
      const currentCode = runtime.store.getSocketRoomCode(socket.id)
      const current = currentCode ? runtime.store.getRoom(currentCode) : undefined
      if ((event === 'room:join' || event === 'room:create') && current?.matchId && !outcome(current) &&
          current.players.some(player => player.socketId === socket.id))
        throw new PublicError(409, 'ACTIVE_MATCH', 'Hãy rời ván hiện tại trước khi chuyển phòng.')
      const moderated = event === 'room:moderate' && payload.action === 'KICK' && code ? runtime.store.getRoom(code) : undefined
      const kickedMatch = moderated?.matchId && !outcome(moderated) && moderated.players.some(player => player.socketId === payload.target)
        ? structuredClone(moderated) : undefined
      const leavingUno = event === 'room:leave' && (current?.unoState?.status === 'PLAYING' || (current?.meoState && !outcome(current))) &&
        current.players.some(player => player.socketId === socket.id) ? current : undefined
      if (event === 'room:leave' && code && !leavingUno) {
        const room = runtime.store.getRoom(code)
        if (room?.matchId && !runtime.store.pictionaryContinuesWithout(room, socket.id) && room.players.some(player => player.socketId === socket.id)) {
          if (!outcome(room)) {
            if (room.caroState) {
              room.caroState.winner = room.caroState.players.X.socketId === socket.id ? 'O' : 'X'
              room.finishReason = 'LEFT_ROOM'
            } else if (room.chessState) {
              room.chessState.winner = room.chessState.players.w.socketId === socket.id ? 'b' : 'w'
              room.chessState.reason = 'LEFT_ROOM'
            } else if (room.xiangqiState) {
              room.xiangqiState.winner = room.xiangqiState.players.r.socketId === socket.id ? 'b' : 'r'
              room.xiangqiState.reason = 'LEFT_ROOM'
            }
          }
          projection = { room: structuredClone(room), abort: !outcome(room) }
        }
      }
      const callArgs = [...args]
      const capture = (value: unknown) => { response = value }
      if (ackIndex >= 0) callArgs[ackIndex] = capture
      else if (admissionCommands.has(event)) callArgs[1] = capture
      await handler(...callArgs as Args)
      if (leavingUno) projection = unoDepartureProjection(leavingUno, runtime.store.getRoom(leavingUno.code))
      // Admission handlers report denials by ack, including after a draft mutation.
      // Propagate them across the draft boundary even for fire-and-forget commands.
      if (admissionCommands.has(event) && response && typeof response === 'object' && 'ok' in response && response.ok === false) {
        const rejected = response as { code?: string; error?: string }
        throw new PublicError(409, rejected.code ?? 'REQUEST_REJECTED', rejected.error ?? 'Thao tác thất bại.')
      }
      if (kickedMatch && !runtime.store.getRoom(kickedMatch.code)?.players.some(player => player.socketId === payload.target))
        projection = { room: kickedMatch, abort: true, abortReason: 'KICKED' }
      const member = runtime.store.member(socket.id)
      if (member) {
        member.accountId = socket.data.session.accountId
        member.registered = !socket.data.session.account.isGuest
        member.connected = true
      }
      if (!projection) {
        const activeCode = runtime.store.getSocketRoomCode(socket.id)
        const active = activeCode ? runtime.store.getRoom(activeCode) : undefined
        if (active && outcome(active)) projection = { room: structuredClone(active), abort: false }
      }
      return clean(projection ? { __runtimeResult: 'room-command-v1', response, projection } : response)
    }) }).then(async response => {
      await persistRoomProjection(runtime.prisma, response, runtime)
      const activeCode = runtime.store.getSocketRoomCode(socket.id)
      const room = activeCode ? runtime.store.getRoom(activeCode) : undefined
      // Terminal projections retain the existing immediate history/Elo contract. Normal moves only commit their event.
      if (room && outcome(room) && !room.ratingResults && (!leaveResult(response) || response.projection.room.matchId !== room.matchId))
        await persistRoomProjection(runtime.prisma, { __runtimeResult: 'room-command-v1', response: null, projection: { room: structuredClone(room), abort: false } }, runtime)
      ack?.(leaveResult(response) ? response.response : response)
    }).catch(error => ack?.({ ok: false, code: error instanceof PublicError ? error.code : 'REQUEST_REJECTED', error: error instanceof Error ? error.message : 'Thao tác thất bại.' }))
    listenerTails.set(socket, listener.then(() => {}, () => {}))
  })
}
