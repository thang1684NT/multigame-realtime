import type { GameKey } from '@multigame/contracts'
import type { PrismaClient } from '@prisma/client'
import type { Server, Socket } from 'socket.io'
import type { z } from 'zod'
import type { ChessPool, ChessCasualClock } from '@multigame/contracts/chess'
import type { StockfishService } from '../../infrastructure/bots/stockfish.service.js'
import type { ChessMatchmaking } from '../../modules/rooms/services/chess-matchmaking.service.js'
import type { XiangqiBots } from '../../infrastructure/bots/xiangqi-bots.service.js'
import type { XiangqiMatchmaking } from '../../modules/rooms/services/xiangqi-matchmaking.service.js'
import type { XiangqiVariant } from '@multigame/contracts/xiangqi'
import type { Accounts } from '../../modules/auth/services/auth.service.js'
import type { RoomInvites } from '../../modules/rooms/services/room-invite.service.js'
import type { ActiveRoom, LobbyStore } from '../../modules/rooms/services/room.service.js'
export type QueueEntry = { members: string[]; game: GameKey; mode: 'CASUAL' | 'RANKED'; pool?: ChessPool; clock?: ChessCasualClock; variant?: XiangqiVariant; xuStake?: number; since?: number; rating?: number; placements?: number }
export type GatewayContext = {
  stockfish: StockfishService
  chessMatchmaking: ChessMatchmaking
  xiangqiBots: XiangqiBots
  xiangqiMatchmaking: XiangqiMatchmaking
  io: Server
  socket: Socket
  store: LobbyStore
  prisma: PrismaClient
  session: NonNullable<Awaited<ReturnType<Accounts['session']>>>
  invites: RoomInvites
  publish: (room: ActiveRoom) => void
  handle: <T>(
    event: string,
    schema: z.ZodType<T>,
    action: (input: T) => unknown | Promise<unknown>
  ) => void
  roomFor: (code: string, host?: boolean) => ActiveRoom
  queued: Map<string, QueueEntry>
  enabledGames: () => string[]
}
