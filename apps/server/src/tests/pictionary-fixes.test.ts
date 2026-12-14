import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { MAX_POINTS_PER_ROUND, MAX_STROKES_PER_ROUND, pictionaryEngine, type PictionaryGameState } from '../game-engines/pictionary/pictionary.engine.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

const PLAYERS = [
  { socketId: 'd', nickname: 'Vẽ' },
  { socketId: 'g1', nickname: 'Một' },
  { socketId: 'g2', nickname: 'Hai' }
]
const points = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => ({ x: ((from + index) % 100) / 100, y: 0.5 }))

function draw(state: PictionaryGameState, id: string | undefined, batch: Array<{ x: number; y: number }>) {
  return pictionaryEngine.onAction(state, 'd', { type: 'stroke', stroke: { id, points: batch, color: '#1a2635', size: 6 } })
}

describe('Pictionary strokes', () => {
  it('joins the batches of one pen press into one stroke without repeating the shared point', () => {
    let state = pictionaryEngine.onStart(PLAYERS)
    for (const batch of [points(3, 0), points(3, 2), points(3, 4)]) {
      const result = draw(state, 'press-1', batch)
      if (!result.ok) throw new Error(result.error)
      state = result.state
    }
    expect(state.strokes).toHaveLength(1)
    expect(state.strokes[0]!.points).toEqual(points(7))
    const next = draw(state, 'press-2', points(2, 50))
    expect(next.ok && next.state.strokes).toHaveLength(2)
  })

  it('lets one long press send more batches than the stroke limit', () => {
    let state = pictionaryEngine.onStart(PLAYERS)
    for (let index = 0; index < MAX_STROKES_PER_ROUND * 2; index += 1) {
      const result = draw(state, 'long', points(2, index))
      if (!result.ok) throw new Error(`batch ${index}: ${result.error}`)
      state = result.state
    }
    expect(state.strokes).toHaveLength(1)
  })

  it('still bounds the total number of points kept for a round', () => {
    let state = pictionaryEngine.onStart(PLAYERS)
    let error = ''
    for (let index = 0; index <= MAX_POINTS_PER_ROUND / 200; index += 1) {
      const result = draw(state, `press-${index}`, points(200))
      if (!result.ok) { error = result.error; break }
      state = result.state
    }
    expect(error).toMatch(/giới hạn nét vẽ/i)
    expect(state.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0)).toBeLessThanOrEqual(MAX_POINTS_PER_ROUND)
  })
})

describe('Pictionary answer privacy and hints over sockets', () => {
  let store: LobbyStore
  let httpServer: HttpServer
  let io: SocketIOServer
  let url = ''
  let clients: ClientSocket[] = []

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
    if (httpServer.listening) await new Promise<void>((resolve) => httpServer.close(() => resolve()))
  })

  async function connect() {
    const client = createClient(url, { transports: ['websocket'], forceNew: true, reconnection: false })
    await once(client, 'connect')
    clients.push(client)
    return client
  }
  const send = (client: ClientSocket, event: string, payload: unknown) => client.timeout(2000).emitWithAck(event, payload)

  async function startGame() {
    const drawer = await connect(), first = await connect(), second = await connect()
    const created = await send(drawer, 'room:create', { nickname: 'Vẽ', name: 'Phòng kiểm thử', game: 'PICTIONARY', visibility: 'PRIVATE' })
    const code: string = created.room.code
    await send(first, 'room:join', { nickname: 'Một', code })
    await send(second, 'room:join', { nickname: 'Hai', code })
    await send(drawer, 'game:start', { code })
    store.getRoom(code)!.pictionaryState!.secretWord = 'con mèo'
    return { drawer, first, second, code }
  }
  const textsSeenBy = (client: ClientSocket) => {
    const texts: string[] = []
    client.on('chat:message', (message: { text: string }) => texts.push(message.text))
    return texts
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

  it('lets only the drawer take back the last pen press, for everyone', async () => {
    const { drawer, first, code } = await startGame()
    const line = (id: string, y: number) => ({ code, id, points: [{ x: 0.1, y }, { x: 0.2, y }], color: '#1a2635', size: 6 })
    await send(drawer, 'draw:stroke', line('press-1', 0.1))
    await send(drawer, 'draw:stroke', line('press-2', 0.5))
    await settle()
    expect((await send(first, 'draw:undo', { code })).ok).toBe(false)
    const pushed = once(first, 'pictionary:state') as Promise<[{ state: { strokes: Array<{ points: Array<{ y: number }> }> } }]>
    expect((await send(drawer, 'draw:undo', { code })).ok).toBe(true)
    const [message] = await pushed
    expect(message.state.strokes).toHaveLength(1)
    expect(message.state.strokes[0]!.points[0]!.y).toBe(0.1)
    await send(drawer, 'draw:undo', { code })
    expect((await send(drawer, 'draw:undo', { code })).ok).toBe(true)
    expect(store.getRoom(code)!.pictionaryState!.strokes).toHaveLength(0)
  })

  it.each(['là con mèo đó', 'CONMEO'])('shows a guess containing the answer (%s) only to its sender', async (text) => {
    const { drawer, first, second, code } = await startGame()
    const seen = { drawer: textsSeenBy(drawer), first: textsSeenBy(first), second: textsSeenBy(second) }
    const ack = await send(first, 'guess:submit', { code, text })
    await settle()
    // Same answer as any wrong guess, so the reply cannot be used to probe for the word.
    expect(ack).toEqual({ ok: true, correct: false, pointsEarned: 0 })
    expect(seen.first).toContain(text)
    expect(seen.second).not.toContain(text)
    expect(seen.drawer).not.toContain(text)
    expect(store.getRoom(code)!.messages.map((message) => message.text)).not.toContain(text)
  })

  it('still shows an ordinary wrong guess to the whole room', async () => {
    const { first, second, code } = await startGame()
    const texts = textsSeenBy(second)
    await send(first, 'guess:submit', { code, text: 'con chó' })
    await settle()
    expect(texts).toContain('con chó')
  })

  it('pushes a new hint to guessers when half of the round has passed', async () => {
    const { drawer, first, code } = await startGame()
    await settle()
    let drawerStates = 0
    drawer.on('pictionary:state', () => { drawerStates += 1 })
    const pushed = once(first, 'pictionary:state') as Promise<[{ state: { hint: string; secretWord: string | null } }]>
    const state = store.getRoom(code)!.pictionaryState!
    state.drawn = true // a blank board this far into a round would pass the turn on
    state.roundEndsAt = new Date(Date.now() + state.roundDurationSec * 500 - 1000).toISOString()
    const [message] = await pushed
    expect(message.state.hint).toBe('c _ _   _ _ _')
    expect(message.state.secretWord).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(drawerStates).toBe(0)
  }, 10_000)
})
