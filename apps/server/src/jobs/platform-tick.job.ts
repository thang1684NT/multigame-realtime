import { applyNoticeConfig, maintenanceActive, publicNotices } from '../modules/admin/services/platform-notices.js'
import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'
import { caroBot } from '../game-engines/shared/bot.providers.js'
import { setBlockedWords } from '../modules/chat/services/chat-filter.service.js'
import { setCustomWordPacks } from '../modules/games/repositories/word.repository.js'
import { outcome, persistMatch } from '../modules/games/services/match-result.service.js'
import { LobbyStore, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import type { StockfishService } from '../infrastructure/bots/stockfish.service.js'
import type { ChessMatchmaking } from '../modules/rooms/services/chess-matchmaking.service.js'
import type { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import type { XiangqiMatchmaking } from '../modules/rooms/services/xiangqi-matchmaking.service.js'
export function startPlatformTick(context: {
  stockfish: StockfishService
  chessMatchmaking: ChessMatchmaking
  xiangqiBots: XiangqiBots
  xiangqiMatchmaking: XiangqiMatchmaking
  io: Server
  store: LobbyStore
  prisma: PrismaClient
  disconnected: Map<string, number>
  recorded: Set<string>
  announced: Set<string>
  publish: (room: ActiveRoom) => void
  capture: () => Promise<void>
  isStopped: () => boolean
  setEnabledGames: (games: string[]) => void
}) {
  const {
    io,
    store,
    prisma,
    disconnected,
    recorded,
    announced,
    publish,
    capture,
    isStopped,
    setEnabledGames
  } = context
  let ticking = false,
    lastSnapshot = 0
  const pending = new Set<string>()
  const retryAt = new Map<string, number>()
  const clock = setInterval(async () => {
    if (ticking || isStopped()) return
    ticking = true
    try {
      for (const [id, deadline] of disconnected)
        if (deadline <= Date.now()) {
          const code = store.getSocketRoomCode(id),
            room = code ? store.getRoom(code) : undefined
          if (
            room?.matchId &&
            !outcome(room) &&
            room.players.some((player) => player.socketId === id)
          ) {
            const opponent = room.players.find(
              (player) => player.socketId !== id && player.connected !== false
            )
            if (opponent && room.caroState) {
              room.caroState.winner = room.caroState.players.X.socketId === id ? 'O' : 'X'
              room.finishReason = 'DISCONNECT'
              await persistMatch(prisma, room)
            } else if (opponent && room.chessState) {
              room.chessState.winner = room.chessState.players.w.socketId === id ? 'b' : 'w'
              room.chessState.reason = 'DISCONNECT'
              await persistMatch(prisma, room)
            } else if (opponent && room.xiangqiState) {
              room.xiangqiState.winner = room.xiangqiState.players.r.socketId === id ? 'b' : 'r'
              room.xiangqiState.reason = 'DISCONNECT'
              await persistMatch(prisma, room)
            } else
              await prisma.matchRecord.updateMany({
                where: { id: room.matchId, status: 'IN_GAME' },
                data: {
                  status: 'ABORTED',
                  endedAt: new Date(),
                  result: { reason: 'DISCONNECT', winners: [], draw: true }
                }
              })
          }
          disconnected.delete(id)
          const result = store.leaveRoom(id)
          if (result?.updatedRoom) publish(result.updatedRoom)
        }
      for (const room of store.tickCaroGames()) {
        if (room.caroState?.winner) store.systemMessage(room, 'Ván Caro kết thúc vì hết tổng thời gian.')
        publish(room)
      }
      for (const room of store.tickChessGames()) {
        if (room.chessState?.winner) store.systemMessage(room, 'Ván cờ vua đã kết thúc.')
        publish(room)
      }
      for (const room of store.tickXiangqiGames()) {
        store.systemMessage(room, 'Ván cờ tướng kết thúc vì hết giờ.')
        publish(room)
      }
      for (const room of store.allRooms()) {
        if (room.xiangqiState && !room.xiangqiState.winner && Date.now() >= room.xiangqiState.startsAt) {
          const state = room.xiangqiState, bot = room.players.find(player => player.isBot && player.socketId === state.players[state.turn].socketId)
          const key = room.code
          if (bot && !pending.has(key) && (retryAt.get(key) ?? 0) <= Date.now()) {
            const matchId = room.matchId, ply = state.moves.length
            const valid = () => !isStopped() && store.getRoom(key) === room && room.xiangqiState === state && room.matchId === matchId && !state.winner && state.moves.length === ply && room.players.includes(bot)
            pending.add(key)
            void context.xiangqiBots.choose(state, store.xiangqiBotPosition(room), bot.botElo ?? 1000, valid).then(async move => {
              if (!move || !valid()) return
              store.playXiangqi(bot.socketId, key, move.slice(0, 2), move.slice(2, 4))
              retryAt.delete(key); publish(room); await capture()
            }).catch(() => {
              retryAt.set(key, Date.now() + 5000)
              if (retryAt.size > 200) retryAt.delete(retryAt.keys().next().value!)
            }).finally(() => pending.delete(key))
          }
        }
        if (room.chessState && !room.chessState.winner && Date.now() >= (room.chessState.startsAt ?? 0)) {
          const bot = room.players.find(
            (player) =>
              player.isBot &&
              player.socketId === room.chessState!.players[room.chessState!.turn].socketId
          )
          if (bot) {
              const key = room.code
              if (!pending.has(key) && (retryAt.get(key) ?? 0) <= Date.now()) {
                const matchId = room.matchId, fen = room.chessState.fen
                const valid = () => !isStopped() && store.getRoom(key) === room && room.matchId === matchId &&
                  !room.chessState?.winner && room.chessState?.fen === fen && room.players.includes(bot)
                pending.add(key)
                const elo = bot.botElo ?? ({ easy: 500, medium: 1500, hard: 2500 }[bot.difficulty ?? 'medium'])
                void context.stockfish.choose(room.chessState, elo, valid).then(async move => {
                  if (!move || !valid()) return
                  store.playChess(bot.socketId, key, move.slice(0, 2), move.slice(2, 4), move[4])
                  retryAt.delete(key)
                  publish(room)
                  await capture()
                }).catch(() => {
                  retryAt.set(key, Date.now() + 5000)
                  if (retryAt.size > 200) retryAt.delete(retryAt.keys().next().value!)
                }).finally(() => pending.delete(key))
              }
          }
        }
        if (room.caroState && !room.caroState.winner && Date.now() >= (room.caroState.startsAt ?? 0)) {
          const bot = room.players.find(
            (player) =>
              player.isBot &&
              player.socketId === room.caroState!.players[room.caroState!.currentTurn].socketId
          )
          if (bot) {
            const move = caroBot(room.caroState, bot.difficulty ?? 'easy')
            if (move) {
              store.applyCaroMove({
                socketId: bot.socketId,
                code: room.code,
                row: move.row,
                col: move.col
              })
              publish(room)
            }
          }
        }
        if (room.matchId && outcome(room) && !announced.has(room.matchId)) {
          if (!recorded.has(room.matchId) || ((room.settings?.chessPool || room.game === 'XIANGQI') && room.settings?.mode === 'RANKED' && !room.ratingResults)) {
            await persistMatch(prisma, room)
            recorded.add(room.matchId)
          }
          announced.add(room.matchId)
          store.systemMessage(room, 'Ván đã kết thúc. Kết quả được lưu vào lịch sử trận.')
          publish(room)
          if (recorded.size > 10000) recorded.delete(recorded.values().next().value!)
          if (announced.size > 10000) announced.delete(announced.values().next().value!)
        }
      }
      // Maintenance: no new ranked pairings (queued players wait; matches in progress continue).
      if (!maintenanceActive()) {
        void context.chessMatchmaking.tick().catch(() => console.error('Chess matchmaking tick failed.'))
        void context.xiangqiMatchmaking.tick().catch(() => console.error('Xiangqi matchmaking tick failed.'))
      }
      if (Date.now() - lastSnapshot >= 5000) {
        lastSnapshot = Date.now()
        const config = await prisma.platformConfig.findMany()
        // Announcements/maintenance: broadcast when what players see changes (new, ended or expired).
        if (applyNoticeConfig(config)) context.io.emit('platform:notices', publicNotices())
        const games = config.find((item) => item.key === 'enabledGames')?.value
        const blockedWords = config.find((item) => item.key === 'chatBlockedWords')?.value
        if (Array.isArray(blockedWords))
          setBlockedWords(blockedWords.filter((word): word is string => typeof word === 'string'))
        if (Array.isArray(games))
          setEnabledGames(games.filter((value): value is string => typeof value === 'string'))
        setCustomWordPacks(
          Object.fromEntries(
            config
              .filter((item) => item.key.startsWith('words:') && Array.isArray(item.value))
              .map((item) => [item.key.slice(6), item.value as string[]])
          )
        )
        for (const room of store.allRooms()) {
          if (room.pictionaryState?.status === 'DRAWING') publish(room)
          if (
            (room.status === 'WAITING' || outcome(room)) &&
            Date.now() - (room.lastActiveAt ?? Date.now()) > 30 * 60_000
          ) {
            for (const member of [...room.players, ...(room.spectators ?? [])]) {
              io.to(member.socketId).emit('room:kicked')
              store.leaveRoom(member.socketId)
            }
          }
        }
        void capture()
      }
    } catch {
      console.error('Platform tick failed; will retry.')
    } finally {
      ticking = false
    }
  }, 500)
  clock.unref()

  return () => clearInterval(clock)
}
