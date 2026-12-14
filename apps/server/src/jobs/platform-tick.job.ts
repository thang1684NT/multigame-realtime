import { applyNoticeConfig, maintenanceActive, publicNotices } from '../modules/admin/services/platform-notices.js'
import { randomUUID } from 'node:crypto'
import { meoDeadline } from '../game-engines/meono/meono.engine.js'
import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { caroBot } from '../game-engines/shared/bot.providers.js'
import { unoBotAction, unoBotThinkDelayMs } from '../game-engines/uno/uno.bot.js'
import { finishUnoGame, unoCallWindows, unoCurrentSocketId } from '../game-engines/uno/uno.engine.js'
import { pictionaryEngine } from '../game-engines/pictionary/pictionary.engine.js'
import { setBlockedWords } from '../modules/chat/services/chat-filter.service.js'
import { setCustomWordPacks } from '../modules/games/repositories/word.repository.js'
import { outcome } from '../modules/games/services/match-result.service.js'
import { virtualMoveDelayMs } from '../modules/rooms/services/virtual-rooms.service.js'
import { virtualConfigKeys } from '../modules/rooms/services/virtual-config.js'
import { LobbyStore, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import { fundRoom } from '../modules/rooms/services/room-escrow.service.js'
import type { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import type { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import type { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import type { XiangqiMatchmaking } from '../modules/rooms/services/xiangqi-matchmaking.service.js'
import { afterRoomCommit, persistRoomProjection, unoDepartureProjection, type RoomRuntime } from '../realtime/room-runtime.js'
import { getLobbyPublisher } from '../realtime/lobby-publisher.js'
import { createPictionaryHintPublisher } from '../realtime/pictionary-hints.js'
import { boundedJob, startScheduler } from './scheduler.js'

export function boardDeadline(room: ActiveRoom) {
  if (room.meoState) return meoDeadline(room.meoState)
  const caro = room.caroState
  if (caro && !caro.winner) return Math.min(caro.turnDeadlineAt ?? Infinity, caro.clock ? caro.clock.lastTick + caro.clock.remaining[caro.currentTurn] : Infinity)
  const uno = room.unoState
  if (uno?.status === 'PLAYING') return Math.min(uno.turnDeadlineAt, uno.unoWindow?.expiresAt ?? Infinity)
  const state = room.chessState ?? room.xiangqiState
  if (!state || state.winner) return Infinity
  const side = state.turn as keyof typeof state.remaining
  const remaining = state.remaining[side]
  return Math.min(state.turnDeadlineAt ?? Infinity, remaining < 0 ? Infinity : state.lastTick + remaining)
}

export function startPlatformTick(context: {
  stockfish: StockfishService; chessMatchmaking: ChessMatchmaking; xiangqiBots: XiangqiBots; xiangqiMatchmaking: XiangqiMatchmaking
  io: Server; store: LobbyStore; prisma: PrismaClient; runtime?: RoomRuntime
  disconnected: Map<string, number>; recorded: Set<string>; announced: Set<string>
  publish: (room: ActiveRoom) => void; capture: () => Promise<void>; isStopped: () => boolean; setEnabledGames: (games: string[]) => void
  caroBots?: { choose: (state: NonNullable<ActiveRoom['caroState']>, difficulty: string, valid: () => boolean) => Promise<{row: number; col: number} | undefined> }
  closeBots?: () => Promise<void>
  applyVirtualConfig?: (rows: {key: string; value: unknown}[]) => void
}) {
  const { io, store, prisma, disconnected, recorded, announced, publish, capture } = context
  const running = new Map<string, Promise<unknown>>()
  const choices = new Set<Promise<unknown>>()
  const pendingActions = new Map<string, string>()
  const pendingBots = new Set<string>(), failures = new Map<string, number>(), retryAt = new Map<string, number>()
  const bothReadyRetryAt = new Map<string, number>()
  const virtualNextMoveAt = new Map<string, number>()
  let stopped = false
  const command = (room: ActiveRoom, event: string, work: () => unknown | Promise<unknown>) => {
    const key = room.code + ':' + event
    if (running.has(key) || stopped || context.isStopped()) return running.get(key) ?? Promise.resolve()
    const action = async () => {
      const result = await work()
      if (result && typeof result === 'object' && '__runtimeResult' in result) return result
      // Announcements run only after settlement and should not project the same match again.
      if (event === 'match:announced') return null
      const current = store.getRoom(room.code)
      return current && outcome(current) ? { __runtimeResult: 'room-command-v1', response: null, projection: { room: structuredClone(current), abort: false } } : null
    }
    const actionId = pendingActions.get(key) ?? randomUUID()
    pendingActions.set(key, actionId)
    const input = { codes: [room.code], actorId: 'scheduler:' + room.code, event, actionId }
    const execute = async () => {
      let last: unknown
      for (let attempt = 0; attempt < 3; attempt++) {
        try { return context.runtime ? await context.runtime.run(input, action) : await action() }
        catch (error) { last = error; if (!(error && typeof error === 'object' && 'code' in error && error.code === 'COMMIT_UNCERTAIN')) { pendingActions.delete(key); throw error } }
      }
      throw last
    }
    const result = execute()
      .then(async value => { await persistRoomProjection(prisma, value, context.runtime); pendingActions.delete(key) })
      .catch(() => { if (!stopped) console.error(`Room scheduler ${event} failed; durable recovery retained.`) })
      .finally(() => { running.delete(key) })
    running.set(key, result)
    return result
  }
  const publishHints = createPictionaryHintPublisher(io, store)
  const clock = startScheduler({ name: 'clock', intervalMs: 100, work: () => {
    publishHints()
    const now = Date.now()
    for (const room of store.allRooms()) {
      const disconnectDeadline = Math.min(...room.players.filter(player => player.connected === false).map(player => disconnected.get(player.socketId) ?? Infinity))
      if (boardDeadline(room) <= now && boardDeadline(room) <= disconnectDeadline) void command(room, 'clock:deadline', () => {
        const changed = store.tickBoardRoom(room.code)
        if (changed) publish(changed)
      })
      if (room.pictionaryState?.status === 'DRAWING' && Date.parse(room.pictionaryState.roundEndsAt) <= now)
        void command(room, 'pictionary:deadline', () => {
          const result = store.expirePictionaryRoom(room.code)
          if (!result) return
          io.to(room.code).emit('round:end', { code: room.code, revealedWord: result.revealedWord, finished: result.finished, nextDrawerNickname: result.nextDrawerNickname, scoreboard: result.scoreboard })
          for (const member of [...result.room.players, ...(result.room.spectators ?? [])]) io.to(member.socketId).emit('pictionary:state', { code: room.code, state: pictionaryEngine.getPublicState(result.room.pictionaryState!, member.socketId) })
          publish(result.room)
        })
      if (store.isPictionaryDrawerIdle(room, now))
        void command(room, 'pictionary:idle', () => {
          const result = store.skipIdlePictionaryRoom(room.code)
          if (!result) return
          io.to(room.code).emit('round:end', { code: room.code, revealedWord: result.revealedWord, finished: result.finished, nextDrawerNickname: result.nextDrawerNickname, scoreboard: result.scoreboard })
          for (const member of [...result.room.players, ...(result.room.spectators ?? [])]) io.to(member.socketId).emit('pictionary:state', { code: room.code, state: pictionaryEngine.getPublicState(result.room.pictionaryState!, member.socketId) })
          publish(result.room)
        })
      if (room.virtualRoom && room.status === 'WAITING') continue // VirtualRoomsService handles the initial ready window.
      if (room.status === 'WAITING' && room.settings?.mode !== 'RANKED'
        && room.players.some(player => player.isBot && !player.ready && player.botReadyAt !== undefined && now >= player.botReadyAt))
        void command(room, 'bot:ready', async () => {
          const current = store.getRoom(room.code)
          if (!current) return null
          const target = current.players.find(player => player.isBot && !player.ready && player.botReadyAt !== undefined && Date.now() >= player.botReadyAt)
          if (!target) return null
          target.ready = true
          // Practice rooms (UNO botPractice) never auto-start when a bot readies:
          // the host presses start in the waiting room. Other games keep the shortcut.
          if (current.game !== 'MEONO' && !(current.game === 'UNO' && current.settings?.botPractice) && current.players.every(player => player.isBot || player.ready)) {
            await fundRoom(prisma, current)
            const started = store.startGame({ socketId: current.hostSocketId, code: current.code })
            if (started.ok) { publish(started.room); return started.room }
          }
          publish(current)
          return current
        })
      if (room.status === 'WAITING' && room.game !== 'MEONO' && !(room.game === 'UNO' && room.settings?.botPractice) && !room.matchmakingManaged && !room.pairedRoom && room.players.length === 2
        && (room.virtualRoom || room.players.some(player => player.isBot))
        && room.players.every(player => player.ready) && (bothReadyRetryAt.get(room.code) ?? 0) <= now)
        void command(room, 'both-ready:start', async () => {
          const current = store.getRoom(room.code)
          if (!current || current.status !== 'WAITING' || current.players.length !== 2 || !current.players.every(player => player.ready)) return null
          try {
            await fundRoom(prisma, current)
            const started = store.startGame({ socketId: current.hostSocketId, code: current.code })
            if (started.ok) { publish(started.room); return started.room }
          } catch {
            bothReadyRetryAt.set(room.code, Date.now() + 2000)
          }
          bothReadyRetryAt.set(room.code, Date.now() + 2000)
          publish(current)
          return current
        })
    }
  } })
  const botStateKey = (room: ActiveRoom) => {
    const uno = room.unoState
    // Chat and spectator updates do not invalidate an in-flight card decision.
    if (uno) return JSON.stringify([room.matchId, uno.turnCount, unoCurrentSocketId(uno), uno.drawnCardId, unoCallWindows(uno), uno.lastAction, uno.departedSocketIds])
    return JSON.stringify([room.matchId, room.version, room.caroState?.moveCount, room.caroState?.currentTurn, room.chessState?.fen, room.xiangqiState?.moves.length, room.xiangqiState?.turn])
  }
  const bots = startScheduler({ name: 'bots', intervalMs: 250, work: () => {
    const rooms = store.allRooms().sort((a, b) => Number(Boolean(a.virtualBotVsBot)) - Number(Boolean(b.virtualBotVsBot)))
    for (const room of rooms) {
      if (room.game === 'UNO' && room.unoState?.status === 'PLAYING' && Date.now() >= room.unoState.startsAt && !pendingBots.has(room.code) && (retryAt.get(room.code) ?? 0) <= Date.now()) {
        const uno = room.unoState
        const windowBot = unoCallWindows(uno)
          .map(window => room.players.find(player => player.isBot && player.socketId === window.socketId))
          .find(player => player && unoBotAction(uno, player.socketId, player.difficulty ?? 'medium', Date.now()))
        const bot = windowBot ?? room.players.find(player => player.isBot && player.socketId === unoCurrentSocketId(uno))
        if (bot) {
          const expected = botStateKey(room), code = room.code, actor = bot.socketId
          const valid = () => { const current = store.getRoom(code); return !stopped && !context.isStopped() && Boolean(current?.unoState) && botStateKey(current!) === expected && !outcome(current!) }
          pendingBots.add(code)
          // Think first, then decide from the freshest state: bots must not
          // answer instantly back-to-back where nobody can follow the play.
          const thinkMs = unoBotThinkDelayMs(bot.difficulty ?? 'medium', Boolean(windowBot))
          const choice = (async () => {
            await new Promise(resolve => setTimeout(resolve, thinkMs))
            if (!valid()) return
            const current = store.getRoom(code)
            if (!current?.unoState) return
            const move = unoBotAction(current.unoState, actor, bot.difficulty ?? 'medium', Date.now())
            if (!move) return
            return command(current, 'bot:result', () => {
              if (!valid()) return
              const result = store.applyUnoAction({ socketId: actor, code, action: move })
              if (!result.ok) throw new Error(result.error)
              failures.delete(code); retryAt.delete(code)
              const latest = store.getRoom(code)
              if (latest) publish(latest)
            })
          })().catch(() => {
            if (!valid()) return
            const count = (failures.get(code) ?? 0) + 1
            failures.set(code, count); retryAt.set(code, Date.now() + 5000)
            if (count < 3) return
            return command(room, 'bot:failed', () => {
              const current = store.getRoom(code)
              if (!valid() || !current?.unoState || current.unoState.status === 'FINISHED') return
              const winner = current.players.find(player => player.socketId !== actor && !player.isBot)?.socketId ?? current.players.find(player => player.socketId !== actor)?.socketId
              if (!winner) return
              current.unoState = finishUnoGame(current.unoState, winner)
              current.finishReason = 'BOT_UNAVAILABLE'; store.systemMessage(current, 'Bot lỗi máy chủ. Ván kết thúc, người chơi còn lại thắng do bot không đi được.'); publish(current)
            })
          }).finally(() => { pendingBots.delete(code); choices.delete(choice) })
          choices.add(choice)
        }
        continue
      }
      const state = room.caroState ?? room.chessState ?? room.xiangqiState
      if (!state || state.winner || Date.now() < (state.startsAt ?? 0) || pendingBots.has(room.code) || (retryAt.get(room.code) ?? 0) > Date.now() || (room.virtualRoom && (virtualNextMoveAt.get(room.code) ?? 0) > Date.now())) continue
      const turn = room.caroState?.currentTurn ?? room.chessState?.turn ?? room.xiangqiState!.turn
      const actor = (state.players as Record<string, {socketId: string}>)[turn].socketId
      const bot = room.players.find(player => player.isBot && player.socketId === actor)
      if (!bot) continue
      const expected = botStateKey(room), code = room.code
      const valid = () => { const current = store.getRoom(code); return !stopped && !context.isStopped() && Boolean(current) && botStateKey(current!) === expected && !outcome(current!) && current!.players.some(player => player.socketId === actor) }
      pendingBots.add(code)
      const choose = room.caroState
        ? context.caroBots ? context.caroBots.choose(structuredClone(room.caroState), bot.difficulty ?? 'easy', valid) : Promise.resolve(caroBot(structuredClone(room.caroState), bot.difficulty ?? 'easy'))
        : room.chessState ? context.stockfish.choose(structuredClone(room.chessState), bot.botElo ?? 1500, valid)
          : context.xiangqiBots.choose(structuredClone(room.xiangqiState!), store.xiangqiBotPosition(room), bot.botElo ?? 1000, valid)
      const choice = choose.then(move => {
        if (!move || !valid()) return
        return command(room, 'bot:result', () => {
          if (!valid()) return
          const current = store.getRoom(code)!
          if (typeof move === 'object') { const result = store.applyCaroMove({socketId: actor, code, row: move.row, col: move.col}); if (!result.ok) throw new Error(result.error) }
          else if (current.chessState) store.playChess(actor, code, move.slice(0,2), move.slice(2,4), move[4])
          else store.playXiangqi(actor, code, move.slice(0,2), move.slice(2,4))
          failures.delete(code); retryAt.delete(code)
          if (current.virtualRoom) virtualNextMoveAt.set(code, Date.now() + virtualMoveDelayMs(bot.botElo ?? 1500))
          publish(current)
        })
      }).catch(() => {
        if (!valid()) return
        const count = (failures.get(code) ?? 0) + 1
        failures.set(code, count); retryAt.set(code, Date.now() + 5000)
        if (count < 3) return
        return command(room, 'bot:failed', () => {
          if (!valid()) return
          const current = store.getRoom(code)!
          if (current.caroState) current.caroState.winner = turn === 'X' ? 'O' : 'X'
          if (current.chessState) { current.chessState.winner = turn === 'w' ? 'b' : 'w'; current.chessState.reason = 'BOT_UNAVAILABLE' }
          if (current.xiangqiState) { current.xiangqiState.winner = turn === 'r' ? 'b' : 'r'; current.xiangqiState.reason = 'BOT_UNAVAILABLE' }
          current.finishReason = 'BOT_UNAVAILABLE'; store.systemMessage(current, 'Bot lỗi máy chủ. Ván kết thúc, bạn thắng do bot không đi được.'); publish(current)
        })
      }).finally(() => { pendingBots.delete(code); choices.delete(choice) })
      choices.add(choice)
    }
    for (const code of failures.keys()) if (!store.getRoom(code)) { failures.delete(code); retryAt.delete(code) }
    for (const code of virtualNextMoveAt.keys()) if (!store.getRoom(code)) virtualNextMoveAt.delete(code)
  } })
  const config = startScheduler({ name: 'config', intervalMs: 5000, immediate: true, timeoutMs: 1500, work: async signal => {
    const rows = await boundedJob(prisma.platformConfig.findMany({ where: { OR: [
      { key: { in: [...virtualConfigKeys, 'announcements', 'maintenance', 'chatBlockedWords'] } },
      { key: { startsWith: 'words:' } }
    ] } }), 1500, signal)
    if (signal.aborted || stopped) return
    if (applyNoticeConfig(rows)) io.emit('platform:notices', publicNotices())
    context.applyVirtualConfig?.(rows)
    const games = rows.find(item => item.key === 'enabledGames')?.value
    if (Array.isArray(games)) context.setEnabledGames(games.filter((value): value is string => typeof value === 'string'))
    const words = rows.find(item => item.key === 'chatBlockedWords')?.value
    if (Array.isArray(words)) setBlockedWords(words.filter((word): word is string => typeof word === 'string'))
    setCustomWordPacks(Object.fromEntries(rows.filter(item => item.key.startsWith('words:') && Array.isArray(item.value)).map(item => [item.key.slice(6), item.value as string[]])))
  } })
  const idle = (room: ActiveRoom) => ((room.status === 'WAITING' && !room.virtualRoom) || outcome(room)) &&
    Date.now() - (room.lastActiveAt ?? Date.now()) > 30 * 60000
  const cleanup = startScheduler({ name: 'cleanup', intervalMs: 250, work: () => {
    for (const [id, deadline] of disconnected) {
      if (deadline > Date.now()) continue
      const code = store.getSocketRoomCode(id), room = code ? store.getRoom(code) : undefined
      if (!room) { disconnected.delete(id); continue }
      void command(room, 'disconnect:expired', async () => {
        if ((disconnected.get(id) ?? Infinity) > Date.now()) return
        const current = store.getRoom(room.code)
        if (!current) return
        let projection: unknown
        const unoDeparture = (current.unoState?.status === 'PLAYING' || (current.meoState && !outcome(current))) && current.players.some(player => player.socketId === id)
        if (!unoDeparture && current.matchId && !outcome(current) && !store.pictionaryContinuesWithout(current, id) && current.players.some(player => player.socketId === id)) {
          const opponent = current.players.find(player => player.socketId !== id && player.connected !== false)
          if (opponent && current.caroState) { current.caroState.winner = current.caroState.players.X.socketId === id ? 'O' : 'X'; current.finishReason = 'DISCONNECT' }
          else if (opponent && current.chessState) { current.chessState.winner = current.chessState.players.w.socketId === id ? 'b' : 'w'; current.chessState.reason = 'DISCONNECT' }
          else if (opponent && current.xiangqiState) { current.xiangqiState.winner = current.xiangqiState.players.r.socketId === id ? 'b' : 'r'; current.xiangqiState.reason = 'DISCONNECT' }
          projection = { __runtimeResult: 'room-command-v1', response: null, projection: { room: structuredClone(current), abort: !outcome(current) } }
        }
        const result = store.leaveRoom(id, 'DISCONNECT')
        if (unoDeparture) {
          const terminal = unoDepartureProjection(current, result?.updatedRoom)
          if (terminal) projection = { __runtimeResult: 'room-command-v1', response: null, projection: terminal }
        }
        if (result?.updatedRoom) publish(result.updatedRoom)
        getLobbyPublisher(io, store).markChanged()
        afterRoomCommit(() => disconnected.delete(id))
        return projection
      })
    }
    for (const room of store.allRooms()) if (idle(room))
      void command(room, 'room:idle', () => {
        const current = store.getRoom(room.code)
        if (!current || !idle(current)) return
        for (const member of [...current.players, ...(current.spectators ?? [])]) { io.to(member.socketId).emit('room:kicked'); store.leaveRoom(member.socketId) }
        getLobbyPublisher(io, store).markChanged()
      })
  } })
  const results = startScheduler({ name: 'results', intervalMs: 500, timeoutMs: 2000, work: async signal => {
    for (const room of store.allRooms()) if (room.matchId && outcome(room) && !announced.has(room.matchId)) {
      const matchId = room.matchId
      if (!recorded.has(matchId) || (room.settings?.mode === 'RANKED' && !room.ratingResults)) {
        await persistRoomProjection(prisma, { __runtimeResult: 'room-command-v1', response: null, projection: { room: structuredClone(room), abort: false } }, context.runtime)
        recorded.add(matchId)
      }
      if (signal.aborted || stopped) return
      await command(room, 'match:announced', () => {
        const current = store.getRoom(room.code)
        if (!current || current.matchId !== matchId || !outcome(current)) return
        store.systemMessage(current, 'Ván đã kết thúc. Kết quả được lưu vào lịch sử trận.'); publish(current)
      })
      announced.add(matchId)
      if (recorded.size > 10000) recorded.delete(recorded.values().next().value!)
      if (announced.size > 10000) announced.delete(announced.values().next().value!)
    }
  } })
  const matchmaking = startScheduler({ name: 'matchmaking', intervalMs: 500, timeoutMs: 2000, work: async () => {
    if (!maintenanceActive()) await Promise.allSettled([context.chessMatchmaking.tick(), context.xiangqiMatchmaking.tick()])
  } })
  const checkpoint = startScheduler({ name: 'checkpoint', intervalMs: 5000, timeoutMs: 2000, work: () => capture() })
  return async () => {
    stopped = true
    await Promise.all([clock, bots, config, cleanup, results, matchmaking, checkpoint].map(job => job.stop()))
    await context.closeBots?.()
    // Real pools settle their searches when closed. Keep a bound for custom providers used by embedders/tests.
    await boundedJob(Promise.allSettled([...choices]), 2000).catch(() => undefined)
    await Promise.allSettled(running.values()); pendingActions.clear(); pendingBots.clear(); failures.clear(); retryAt.clear()
  }
}
