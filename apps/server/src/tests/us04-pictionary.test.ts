import { createServer, type Server as HttpServer } from 'node:http'
import { once } from 'node:events'
import { Server as SocketIOServer } from 'socket.io'
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LobbyStore,
  type ActiveRoom,
  type ChatMessage
} from '../modules/rooms/services/room.service.js'
import { registerLobbyHandlers } from '../realtime/handlers/lobby.handler.js'

type DrawStroke = {
  points: Array<{ x: number; y: number }>
  color: string
  size: number
}

type PictionaryPublicState = {
  status: 'DRAWING' | 'ROUND_END' | 'FINISHED'
  roundIndex: number
  totalRounds: number
  drawerSocketId: string
  drawerNickname: string
  roundDurationSec: number
  roundEndsAt: string
  wordLength: number
  secretWord: string | null
  strokes: DrawStroke[]
  scores: Record<string, { nickname: string; score: number }>
  guessedSocketIds: string[]
  revealedWord: string | null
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

function stripVietnamese(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

describe('US-04 Pictionary (Vẽ đoán chữ) Server-Authoritative Gameplay (TDD)', () => {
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

  async function setupThreePlayerPictionaryRoom() {
    const drawer = await connectClient()
    const guesser1 = await connectClient()
    const guesser2 = await connectClient()

    const created = await emitAck<{ room: ActiveRoom }>(drawer, 'room:create', {
      nickname: 'Khánh Hòa',
      name: 'Phòng Vẽ Đoán Chữ',
      game: 'PICTIONARY',
      visibility: 'PUBLIC'
    })
    if (!created.ok) throw new Error(created.error)
    const code = created.room.code

    await emitAck(guesser1, 'room:join', { nickname: 'Minh Anh', code })
    await emitAck(guesser2, 'room:join', { nickname: 'Bảo Ngọc', code })

    return { drawer, guesser1, guesser2, code }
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

  it('US-04 AC1: reveals secret word ONLY to the drawer while guessers receive round timer and real-time strokes', async () => {
    const { drawer, guesser1, guesser2, code } = await setupThreePlayerPictionaryRoom()

    const stateAtDrawer = once(drawer, 'pictionary:state') as Promise<
      [{ code: string; state: PictionaryPublicState }]
    >
    const stateAtGuesser1 = once(guesser1, 'pictionary:state') as Promise<
      [{ code: string; state: PictionaryPublicState }]
    >
    const stateAtGuesser2 = once(guesser2, 'pictionary:state') as Promise<
      [{ code: string; state: PictionaryPublicState }]
    >

    const started = await emitAck<{ pictionaryState: PictionaryPublicState }>(
      drawer,
      'game:start',
      { code }
    )
    expect(started.ok).toBe(true)

    const [[drawerMsg], [guesser1Msg], [guesser2Msg]] = await Promise.all([
      stateAtDrawer,
      stateAtGuesser1,
      stateAtGuesser2
    ])

    expect(typeof drawerMsg.state.secretWord).toBe('string')
    expect((drawerMsg.state.secretWord ?? '').length).toBeGreaterThan(0)
    expect(guesser1Msg.state.secretWord).toBeNull()
    expect(guesser2Msg.state.secretWord).toBeNull()
    expect(guesser1Msg.state.roundDurationSec).toBeGreaterThan(0)
    expect(guesser1Msg.state.wordLength).toBe((drawerMsg.state.secretWord ?? '').length)

    // Non-drawer cannot send strokes
    const forbiddenStroke = await emitAck(guesser1, 'draw:stroke', {
      code,
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.3, y: 0.4 }
      ],
      color: '#126553',
      size: 4
    })
    expect(forbiddenStroke.ok).toBe(false)

    // Drawer sends batched stroke -> guessers receive it in real time
    const strokeAtGuesser1 = once(guesser1, 'draw:stroke') as Promise<
      [{ code: string; stroke: DrawStroke }]
    >
    const strokeRes = await emitAck(drawer, 'draw:stroke', {
      code,
      points: [
        { x: 0.15, y: 0.25 },
        { x: 0.45, y: 0.55 }
      ],
      color: '#1a2635',
      size: 5
    })
    expect(strokeRes.ok).toBe(true)

    const [receivedStroke] = await strokeAtGuesser1
    expect(receivedStroke.stroke.points).toHaveLength(2)
    expect(receivedStroke.stroke.color).toBe('#1a2635')
  })

  it('US-04 AC2: matches guesses ignoring case & Vietnamese accents, awards points to guesser and drawer, and hides the answer from others', async () => {
    const { drawer, guesser1, guesser2, code } = await setupThreePlayerPictionaryRoom()

    const started = await emitAck<{ pictionaryState: PictionaryPublicState }>(
      drawer,
      'game:start',
      { code }
    )
    expect(started.ok).toBe(true)
    if (!started.ok) return
    const secretWord = started.pictionaryState.secretWord
    expect(secretWord).toBeTruthy()
    if (!secretWord) return

    const guesser2Messages: ChatMessage[] = []
    guesser2.on('chat:message', (msg: ChatMessage) => {
      guesser2Messages.push(msg)
    })

    // Wrong guess appears normally in chat
    const wrongGuess = await emitAck<{ correct: boolean }>(guesser1, 'guess:submit', {
      code,
      text: 'không phải từ này đâu'
    })
    expect(wrongGuess).toEqual({ ok: true, correct: false, pointsEarned: 0 })

    // Correct guess typed in UPPERCASE without Vietnamese accents
    const accentFreeAnswer = stripVietnamese(secretWord).toUpperCase()
    const stateAfterCorrect = once(guesser2, 'pictionary:state') as Promise<
      [{ code: string; state: PictionaryPublicState }]
    >

    const correctGuess = await emitAck<{ correct: boolean; pointsEarned: number }>(
      guesser1,
      'guess:submit',
      {
        code,
        text: `  ${accentFreeAnswer}  `
      }
    )
    expect(correctGuess.ok).toBe(true)
    if (!correctGuess.ok) return
    expect(correctGuess.correct).toBe(true)
    expect(correctGuess.pointsEarned).toBeGreaterThan(0)

    const [updatedForGuesser2] = await stateAfterCorrect
    expect(updatedForGuesser2.state.scores[guesser1.id ?? '']?.score).toBeGreaterThan(0)
    expect(updatedForGuesser2.state.scores[drawer.id ?? '']?.score).toBeGreaterThan(0)
    expect(updatedForGuesser2.state.secretWord).toBeNull()

    // Ensure the secret answer text NEVER leaked into guesser2's chat messages
    for (const msg of guesser2Messages) {
      expect(stripVietnamese(msg.text)).not.toContain(stripVietnamese(secretWord))
    }
  })

  it('US-04 AC3: reveals the answer when a round ends, advances the drawer, and shows final scoreboard after the last round', async () => {
    const { drawer, guesser1, guesser2, code } = await setupThreePlayerPictionaryRoom()

    const started = await emitAck<{ pictionaryState: PictionaryPublicState }>(
      drawer,
      'game:start',
      { code }
    )
    expect(started.ok).toBe(true)
    if (!started.ok) return
    const round1Word = started.pictionaryState.secretWord
    expect(round1Word).toBeTruthy()

    // End round 1 -> answer revealed to everyone and drawer advances to guesser1
    const round1EndAtGuesser2 = once(guesser2, 'round:end') as Promise<
      [{ code: string; revealedWord: string; finished: boolean; nextDrawerNickname: string | null }]
    >
    const end1 = await emitAck(drawer, 'round:end', { code })
    expect(end1.ok).toBe(true)

    const [round1Summary] = await round1EndAtGuesser2
    expect(round1Summary.revealedWord).toBe(round1Word)
    expect(round1Summary.finished).toBe(false)
    expect(round1Summary.nextDrawerNickname).toBe('Minh Anh')

    // End round 2 (wait for guesser1 to receive round 2 end before listening for round 3)
    const round2EndAtGuesser1 = once(guesser1, 'round:end')
    expect((await emitAck(drawer, 'round:end', { code })).ok).toBe(true)
    await round2EndAtGuesser1

    // End round 3 (final round of 3-player game) -> finished = true with scoreboard
    const finalEndAtGuesser1 = once(guesser1, 'round:end') as Promise<
      [
        {
          code: string
          revealedWord: string
          finished: boolean
          scoreboard: Array<{ nickname: string; score: number }>
        }
      ]
    >
    expect((await emitAck(drawer, 'round:end', { code })).ok).toBe(true)

    const [finalSummary] = await finalEndAtGuesser1
    expect(finalSummary.finished).toBe(true)
    expect(finalSummary.scoreboard).toHaveLength(3)
  })
})
