import { io, type Socket } from 'socket.io-client'
import type { RoomInput } from '../features/room/services/room-template.service'
import type { Player } from '../services/api'

import type {
  ActiveRoom,
  CaroGameState,
  ChatMessage,
  ChessState,
  DrawStroke,
  PictionaryDrawing,
  PictionaryPublicState,
  PublicRoomSummary,
  VirtualJoinTerms
} from '@multigame/contracts'
export type {
  ActiveRoom,
  CaroGameState,
  ChatMessage,
  ChessState,
  Coord,
  DrawStroke,
  PictionaryPublicState,
  PlayerInfo,
  PublicRoomSummary,
  Stone
} from '@multigame/contracts'

type AckResult<T> = ({ ok: true } & T) | { ok: false; error: string }

let sessionBootstrap: Promise<Player> | null = null
export function ensureGuestSession(): Promise<Player> {
  sessionBootstrap ??= fetch('/api/auth/guest', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  })
    .then(async (response) => {
      if (response.status === 429) throw new Error('Quá nhiều yêu cầu. Vui lòng chờ một phút rồi thử lại.')
      if (!response.ok) throw new Error('Không tạo được phiên chơi.')
      return (await response.json()) as Player
    }, () => { throw new Error('Không thể kết nối máy chủ. Hãy kiểm tra kết nối mạng.') })
    .finally(() => {
      sessionBootstrap = null
    })
  return sessionBootstrap
}

export function createLobbySocket(signal?: AbortSignal, onError?: (message: string) => void): Socket {
  const socket = io({ path: '/socket.io', autoConnect: false, withCredentials: true })
  void ensureGuestSession()
    .then(() => {
      if (!signal?.aborted) socket.connect()
    })
    .catch((error) => {
      if (!signal?.aborted) onError?.(error.message)
    })
  return socket
}

function emitWithAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    if (socket.connected === false) {
      reject(new Error('Mất kết nối tới máy chủ.'))
      return
    }
    const retryable = ['caro:move', 'chess:move', 'xiangqi:move', 'uno:action', 'meono:action'].includes(event) &&
      Boolean(payload && typeof payload === 'object' && 'clientActionId' in payload)
    let attempt = 0, settled = false
    let timeout: number
    const callback = (response: AckResult<T>) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (!response?.ok) {
        reject(new Error(response?.error ?? 'Không thể xử lý yêu cầu thời gian thực.'))
        return
      }
      resolve(response)
    }

    const send = () => {
      timeout = window.setTimeout(() => {
        if (settled) return
        if (retryable && attempt++ === 0 && socket.connected) { send(); return }
        settled = true
        reject(new Error('Máy chủ chưa phản hồi. Vui lòng thử lại.'))
      }, 12000)
      if (payload === undefined) socket.emit(event, callback)
      else socket.emit(event, payload, callback)
    }
    send()
  })
}

export const lobbyClient = {
  chatHistory: (socket: Socket, code: string, before?: string) =>
    emitWithAck<{ messages: ChatMessage[] }>(socket, 'chat:history', { code, before }).then(
      (res) => res.messages
    ),
  command: <T = unknown>(socket: Socket, event: string, input: unknown) =>
    emitWithAck<{ result: T }>(socket, event, input).then((res) => res.result),
  listRooms: (socket: Socket) =>
    emitWithAck<{ rooms: PublicRoomSummary[] }>(socket, 'lobby:list').then((res) => res.rooms),

  createRoom: (
    socket: Socket,
    input: {
      nickname: string
      name: string
      game: RoomInput['game']
      visibility: RoomInput['visibility']
      password?: string
      settings?: Partial<import('@multigame/contracts').RoomSettings>
    }
  ) => emitWithAck<{ room: ActiveRoom }>(socket, 'room:create', input).then((res) => res.room),

  joinRoom: (
    socket: Socket,
    input: { nickname: string; code: string; password?: string; spectator?: boolean; confirmedTerms?: VirtualJoinTerms }
  ) => emitWithAck<{ room: ActiveRoom }>(socket, 'room:join', input).then((res) => res.room),

  leaveRoom: (socket: Socket) => emitWithAck<unknown>(socket, 'room:leave'),

  startGame: (socket: Socket, code: string) =>
    emitWithAck<{
      caroState?: CaroGameState
      pictionaryState?: PictionaryPublicState
      chessState?: ChessState
    }>(socket, 'game:start', { code }),

  playCaroMove: (socket: Socket, input: { code: string; row: number; col: number }) =>
    emitWithAck<{ caroState: CaroGameState }>(socket, 'caro:move', {
      ...input,
      clientActionId: crypto.randomUUID()
    }).then((res) => res.caroState),

  playUnoAction: (socket: Socket, input: { code: string; matchId?: string; action: import('@multigame/contracts/uno').UnoAction }) =>
    emitWithAck<{ unoState: import('@multigame/contracts/uno').UnoPublicState }>(socket, 'uno:action', { ...input, clientActionId: crypto.randomUUID() })
      .then((res) => res.unoState),

  sendDrawStroke: (socket: Socket, input: { code: string } & DrawStroke) =>
    emitWithAck<{ stroke: DrawStroke }>(socket, 'draw:stroke', input),

  clearCanvas: (socket: Socket, code: string) =>
    emitWithAck<unknown>(socket, 'draw:clear', { code }),

  undoStroke: (socket: Socket, code: string) =>
    emitWithAck<unknown>(socket, 'draw:undo', { code }),

  submitGuess: (socket: Socket, input: { code: string; text: string }) =>
    emitWithAck<{ correct: boolean; pointsEarned: number; close?: boolean }>(socket, 'guess:submit', input),

  choosePictionaryWord: (socket: Socket, code: string, word: string) =>
    emitWithAck<unknown>(socket, 'pictionary:choose', { code, word }),

  pictionaryDrawings: (socket: Socket, code: string) =>
    emitWithAck<{ drawings: PictionaryDrawing[] }>(socket, 'pictionary:gallery', { code }).then((res) => res.drawings),

  endPictionaryRound: (socket: Socket, code: string) =>
    emitWithAck<{ revealedWord: string; finished: boolean; nextDrawerNickname: string | null }>(
      socket,
      'round:end',
      { code }
    ),

  sendMessage: (socket: Socket, input: { code: string; text: string; clientMessageId?: string }) =>
    emitWithAck<{ message: ChatMessage }>(socket, 'chat:send', input).then((res) => res.message)
}
