import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import request from 'supertest'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/database.config.js'
import { createRealtimeServer } from '../realtime/socket.server.js'
import { pictionaryEngine } from '../game-engines/pictionary/pictionary.engine.js'
import { LobbyStore, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

const OWNER_A = '11111111-1111-4111-8111-111111111111'
const OWNER_B = '22222222-2222-4222-8222-222222222222'

type AckResponse<T> = ({ ok: true } & T) | { ok: false; error: string }

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: AckResponse<T>) => resolve(res))
    } else {
      socket.emit(event, payload, (res: AckResponse<T>) => resolve(res))
    }
  })
}

describe('Lab 07 Security Fixes Verification (F1, F2, F3)', () => {
  beforeEach(async () => {
    await prisma.room.deleteMany()
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  describe('F1: Broken Access Control (IDOR) & Mass Assignment on /api/rooms/:id', () => {
    it('blocks user B from editing or deleting user A room with 403 and hides ownerId from public responses', async () => {
      const created = await request(app)
        .post('/api/rooms')
        .set('X-Client-Id', OWNER_A)
        .send({ name: 'Phòng của A', game: 'CARO', visibility: 'PUBLIC' })

      expect(created.status).toBe(201)
      expect(created.body.ownerId).toBeUndefined()
      const roomId = created.body.id as string

      // Public listing must never leak ownerId
      const listed = await request(app).get('/api/rooms')
      expect(listed.status).toBe(200)
      expect(listed.body[0]?.ownerId).toBeUndefined()

      // User B cannot update User A's room -> 403
      const forbiddenPut = await request(app)
        .put(`/api/rooms/${roomId}`)
        .set('X-Client-Id', OWNER_B)
        .send({ name: 'B chiếm phòng', game: 'CARO', visibility: 'PUBLIC' })
      expect(forbiddenPut.status).toBe(403)

      // User B cannot delete User A's room -> 403
      const forbiddenDelete = await request(app)
        .delete(`/api/rooms/${roomId}`)
        .set('X-Client-Id', OWNER_B)
      expect(forbiddenDelete.status).toBe(403)
      expect(await prisma.room.count()).toBe(1)

      // Anonymous caller without X-Client-Id cannot delete User A's room -> 403
      const anonDelete = await request(app).delete(`/api/rooms/${roomId}`)
      expect(anonDelete.status).toBe(403)
      expect(await prisma.room.count()).toBe(1)

      // Mass assignment attempt (injecting ownerId in body) rejected with 400
      const massAssign = await request(app)
        .put(`/api/rooms/${roomId}`)
        .set('X-Client-Id', OWNER_A)
        .send({ name: 'Hợp lệ', game: 'CARO', visibility: 'PUBLIC', ownerId: OWNER_B })
      expect(massAssign.status).toBe(400)

      // Real owner A can update and delete
      const ownerPut = await request(app)
        .put(`/api/rooms/${roomId}`)
        .set('X-Client-Id', OWNER_A)
        .send({ name: 'Phòng của A (đã sửa)', game: 'PICTIONARY', visibility: 'PRIVATE' })
      expect(ownerPut.status).toBe(200)

      const ownerDelete = await request(app)
        .delete(`/api/rooms/${roomId}`)
        .set('X-Client-Id', OWNER_A)
      expect(ownerDelete.status).toBe(204)
      expect(await prisma.room.count()).toBe(0)
    })
  })

  describe('F2: Socket.IO Rate Limiting & In-Memory DoS Caps', () => {
    let httpServer: HttpServer
    let io: SocketIOServer
    let clients: ClientSocket[] = []

    afterEach(async () => {
      for (const client of clients) client.disconnect()
      clients = []
      if (io) await new Promise<void>((resolve) => io.close(() => resolve()))
      if (httpServer?.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()))
      }
    })

    it('rate-limits rapid guess:submit spam to block brute-forcing the 120-word Pictionary bank', async () => {
      const store = new LobbyStore()
      httpServer = createServer()
      io = new SocketIOServer(httpServer, { serveClient: false })
      registerLobbyHandlers(io, store)
      httpServer.listen(0, '127.0.0.1')
      await once(httpServer, 'listening')
      const address = httpServer.address()
      if (!address || typeof address === 'string') throw new Error('Invalid address')
      const url = `http://127.0.0.1:${address.port}`

      const connect = async () => {
        const sock = createClient(url, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false
        })
        await once(sock, 'connect')
        clients.push(sock)
        return sock
      }

      const drawer = await connect()
      const guesser1 = await connect()
      const guesser2 = await connect()

      const created = await emitAck<{ room: ActiveRoom }>(drawer, 'room:create', {
        nickname: 'Hòa',
        name: 'Phòng Chống Brute-Force',
        game: 'PICTIONARY',
        visibility: 'PUBLIC'
      })
      expect(created.ok).toBe(true)
      if (!created.ok) return
      const code = created.room.code

      await emitAck(guesser1, 'room:join', { nickname: 'Minh', code })
      await emitAck(guesser2, 'room:join', { nickname: 'Ngọc', code })
      await emitAck(drawer, 'game:start', { code })

      // Rapidly spam 8 wrong guesses; server must throttle once window limit (5) is exceeded
      const results: Array<AckResponse<unknown>> = []
      for (let i = 0; i < 8; i += 1) {
        results.push(await emitAck(guesser1, 'guess:submit', { code, text: `đoán sai ${i}` }))
      }

      expect(results.slice(0, 5).every((r) => r.ok)).toBe(true)
      const throttled = results.slice(5)
      expect(throttled.some((r) => !r.ok && /quá nhanh|giới hạn/i.test(r.error))).toBe(true)
    })

    it('caps total strokes per Pictionary round to prevent unbounded memory exhaustion', () => {
      let state = pictionaryEngine.onStart([
        { socketId: 'd1', nickname: 'Hòa' },
        { socketId: 'g1', nickname: 'Minh' },
        { socketId: 'g2', nickname: 'Ngọc' }
      ])

      let rejected = false
      for (let index = 0; index < 510; index += 1) {
        const res = pictionaryEngine.onAction(state, 'd1', {
          type: 'stroke',
          stroke: { points: [{ x: 0.1, y: 0.1 }], color: '#1a2635', size: 4 }
        })
        if (!res.ok) {
          expect(res.error).toMatch(/giới hạn nét vẽ/i)
          rejected = true
          break
        }
        state = res.state
      }
      expect(rejected).toBe(true)
    })
  })

  describe('F3: HTTP Security Headers, Zod Param Validation, SQLi Proof & Socket Buffer Cap', () => {
    it('sets defensive HTTP security headers, validates route :id with Zod, blocks SQLi payloads without stack traces, and caps Socket.IO buffer', async () => {
      const listRes = await request(app).get('/api/rooms')
      expect(listRes.status).toBe(200)
      expect(listRes.headers['x-powered-by']).toBeUndefined()
      expect(listRes.headers['x-content-type-options']).toBe('nosniff')
      expect(listRes.headers['x-frame-options']).toBe('DENY')
      expect(listRes.headers['referrer-policy']).toBe('no-referrer')

      // Invalid / SQL injection string in :id param rejected with 400 and never leaks stack traces or Prisma details
      const sqliRes = await request(app).get(`/api/rooms/${encodeURIComponent("' OR 1=1 --")}`)
      expect(sqliRes.status).toBe(400)
      expect(JSON.stringify(sqliRes.body)).not.toMatch(/at |prisma|sqlite/i)

      // Socket.IO buffer capped to 32 KB (not 1 MB default)
      const { io: realtimeIo, httpServer: realtimeHttp } = createRealtimeServer(prisma)
      try {
        expect(realtimeIo.opts.maxHttpBufferSize).toBeLessThanOrEqual(32 * 1024)
      } finally {
        await new Promise<void>((resolve) => realtimeIo.close(() => resolve()))
        if (realtimeHttp.listening) {
          await new Promise<void>((resolve) => realtimeHttp.close(() => resolve()))
        }
      }
    })
  })
})
