import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LobbyStore, type ActiveRoom } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

type Stone = 'X' | 'O'

type CaroPublicState = {
  board: Array<Array<Stone | null>>
  currentTurn: Stone
  moveCount: number
  winner: Stone | 'DRAW' | null
  winningLine: Array<{ row: number; col: number }> | null
  lastMove: { row: number; col: number; mark: Stone } | null
  players: {
    X: { socketId: string; nickname: string }
    O: { socketId: string; nickname: string }
  }
}

type AckResponse<T> = ({ ok: true } & T) | { ok: false; error: string }

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Server did not acknowledge event "${event}" within 600ms`))
    }, 600)

    const done = (res: AckResponse<T>) => {
      clearTimeout(timer)
      resolve(res)
    }

    if (payload === undefined) {
      socket.emit(event, done)
    } else {
      socket.emit(event, payload, done)
    }
  })
}

describe('US-03 Caro 15x15 Server-Authoritative Gameplay (TDD)', () => {
  let store: LobbyStore
  let httpServer: HttpServer
  let io: SocketIOServer
  let url = ''
  let clients: ClientSocket[] = []

  async function connectClient(): Promise<ClientSocket> {
    const client = createClient(url, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false
    })
    await once(client, 'connect')
    clients.push(client)
    return client
  }

  async function setupStartedCaroMatch() {
    const playerX = await connectClient()
    const playerO = await connectClient()

    const created = await emitAck<{ room: ActiveRoom }>(playerX, 'room:create', {
      nickname: 'Khánh Hòa',
      name: 'Bàn Caro Chuẩn',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    if (!created.ok) throw new Error(created.error)
    const code = created.room.code

    const joined = await emitAck<{ room: ActiveRoom }>(playerO, 'room:join', {
      nickname: 'Minh Anh',
      code
    })
    if (!joined.ok) throw new Error(joined.error)

    const started = await emitAck<{ caroState: CaroPublicState }>(playerX, 'game:start', { code })
    await new Promise(resolve => setTimeout(resolve, 3000))
    return { playerX, playerO, code, started }
  }

  beforeEach(async () => {
    store = new LobbyStore()
    httpServer = createServer()
    io = new SocketIOServer(httpServer, { serveClient: false })
    registerLobbyHandlers(io, store)
    httpServer.listen(0, '127.0.0.1')
    await once(httpServer, 'listening')
    const address = httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Invalid server address')
    url = `http://127.0.0.1:${address.port}`
    clients = []
  })

  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => io.close(() => resolve()))
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    }
  })

  it('US-03 AC1: places X on an empty cell, broadcasts same coordinates to both players, and switches turn to O', async () => {
    const { playerX, playerO, code, started } = await setupStartedCaroMatch()
    expect(started.ok).toBe(true)
    if (!started.ok) return

    expect(started.caroState.board).toHaveLength(15)
    expect(started.caroState.board[0]).toHaveLength(15)
    expect(started.caroState.currentTurn).toBe('X')

    const stateAtX = once(playerX, 'game:state') as Promise<
      [{ code: string; caroState: CaroPublicState }]
    >
    const stateAtO = once(playerO, 'game:state') as Promise<
      [{ code: string; caroState: CaroPublicState }]
    >

    const moveRes = await emitAck<{ caroState: CaroPublicState }>(playerX, 'caro:move', {
      code,
      row: 7,
      col: 8
    })
    expect(moveRes.ok).toBe(true)

    const [[broadcastX], [broadcastO]] = await Promise.all([stateAtX, stateAtO])
    expect(broadcastX.caroState.board[7]?.[8]).toBe('X')
    expect(broadcastO.caroState.board[7]?.[8]).toBe('X')
    expect(broadcastX.caroState.currentTurn).toBe('O')
    expect(broadcastO.caroState.currentTurn).toBe('O')
    expect(broadcastO.caroState.lastMove).toEqual({ row: 7, col: 8, mark: 'X' })
  })

  it('US-03 AC1 (Server authority): rejects wrong-turn moves, occupied cells, and out-of-bounds coordinates', async () => {
    const { playerX, playerO, code } = await setupStartedCaroMatch()

    // Player O tries moving first when it is X's turn
    const wrongTurn = await emitAck<{ caroState: CaroPublicState }>(playerO, 'caro:move', {
      code,
      row: 3,
      col: 3
    })
    expect(wrongTurn.ok).toBe(false)

    // Out-of-bounds coordinates rejected
    const outOfBounds = await emitAck<{ caroState: CaroPublicState }>(playerX, 'caro:move', {
      code,
      row: 15,
      col: 0
    })
    expect(outOfBounds.ok).toBe(false)

    // Valid move by X at (4, 5)
    const validX = await emitAck<{ caroState: CaroPublicState }>(playerX, 'caro:move', {
      code,
      row: 4,
      col: 5
    })
    expect(validX.ok).toBe(true)

    // Player O tries placing on already occupied cell (4, 5)
    const occupiedAttempt = await emitAck<{ caroState: CaroPublicState }>(playerO, 'caro:move', {
      code,
      row: 4,
      col: 5
    })
    expect(occupiedAttempt.ok).toBe(false)
    if (!occupiedAttempt.ok) {
      expect(occupiedAttempt.error).toMatch(/đã có quân/i)
    }
  })

  it('US-03 AC2 (Horizontal 5-in-a-row): declares winner for both players and rejects subsequent moves', async () => {
    const { playerX, playerO, code } = await setupStartedCaroMatch()

    // X builds row 2 cols 3..7 while O plays row 10 cols 3..6
    for (let offset = 0; offset < 4; offset += 1) {
      const rx = await emitAck<{ caroState: CaroPublicState }>(playerX, 'caro:move', {
        code,
        row: 2,
        col: 3 + offset
      })
      expect(rx.ok).toBe(true)

      const ro = await emitAck<{ caroState: CaroPublicState }>(playerO, 'caro:move', {
        code,
        row: 10,
        col: 3 + offset
      })
      expect(ro.ok).toBe(true)
    }

    const finalAtO = once(playerO, 'game:state') as Promise<
      [{ code: string; caroState: CaroPublicState }]
    >
    const winningMove = await emitAck<{ caroState: CaroPublicState }>(playerX, 'caro:move', {
      code,
      row: 2,
      col: 7
    })
    expect(winningMove.ok).toBe(true)
    if (!winningMove.ok) return

    expect(winningMove.caroState.winner).toBe('X')
    expect(winningMove.caroState.winningLine).toHaveLength(5)

    const [seenByO] = await finalAtO
    expect(seenByO.caroState.winner).toBe('X')

    // Subsequent move after game finished must be rejected
    const afterWinMove = await emitAck<{ caroState: CaroPublicState }>(playerO, 'caro:move', {
      code,
      row: 10,
      col: 7
    })
    expect(afterWinMove.ok).toBe(false)
    if (!afterWinMove.ok) {
      expect(afterWinMove.error).toMatch(/kết thúc/i)
    }
  })

  it('US-03 AC2 (Diagonal 5-in-a-row by O): detects anti-diagonal victory with a distinct coordinate set', async () => {
    const { playerX, playerO, code } = await setupStartedCaroMatch()

    // O builds anti-diagonal: (5,9), (6,8), (7,7), (8,6), (9,5); X plays unrelated cells so X never gets 5
    const xMoves = [
      { row: 0, col: 0 },
      { row: 0, col: 2 },
      { row: 0, col: 4 },
      { row: 14, col: 1 },
      { row: 14, col: 3 }
    ]
    const oMoves = [
      { row: 5, col: 9 },
      { row: 6, col: 8 },
      { row: 7, col: 7 },
      { row: 8, col: 6 },
      { row: 9, col: 5 }
    ]

    for (let step = 0; step < 4; step += 1) {
      expect((await emitAck(playerX, 'caro:move', { code, ...xMoves[step] })).ok).toBe(true)
      expect((await emitAck(playerO, 'caro:move', { code, ...oMoves[step] })).ok).toBe(true)
    }

    expect((await emitAck(playerX, 'caro:move', { code, ...xMoves[4] })).ok).toBe(true)
    const oWin = await emitAck<{ caroState: CaroPublicState }>(playerO, 'caro:move', {
      code,
      ...oMoves[4]
    })
    expect(oWin.ok).toBe(true)
    if (!oWin.ok) return
    expect(oWin.caroState.winner).toBe('O')
    expect(oWin.caroState.winningLine).toHaveLength(5)
  })
})
