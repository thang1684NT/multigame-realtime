import { socketOptions } from '../config/socket.config.js'
import type { PrismaClient } from '@prisma/client'
import { createServer } from 'node:http'
import { Server as SocketIOServer } from 'socket.io'
import { createApp } from '../app.js'
import { ChatRepository } from '../modules/chat/repositories/chat.repository.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from './handlers/lobby.handler.js'
import { installRealtimeMetrics } from '../infrastructure/observability/realtime.metrics.js'

export { SOCKET_MAX_HTTP_BUFFER_BYTES } from '../config/socket.config.js'
export function createRealtimeServer(prisma: PrismaClient, store = new LobbyStore()) {
  const app = createApp(prisma, store)
  const httpServer = createServer(app)
  const io = new SocketIOServer(httpServer, socketOptions())
  installRealtimeMetrics(io)
  registerLobbyHandlers(io, store, new ChatRepository(prisma), prisma)

  return { app, httpServer, io, store }
}

