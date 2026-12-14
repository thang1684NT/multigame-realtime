export type { UnoAction, UnoCard, UnoColor, UnoCardType, UnoPublicState, UnoSeat, UnoPlacement } from './uno.js'
export type GameKey = 'CARO' | 'CHESS' | 'PICTIONARY' | 'XIANGQI' | 'UNO' | 'MEONO'
export type RoomInput = { name: string; game: GameKey; visibility: 'PUBLIC' | 'PRIVATE' }
export type Stone = 'X' | 'O'
export type Coord = { row: number; col: number }

export type LobbySnapshot = {
  epoch: string
  sequence: number
  serverTime: number
  rooms: PublicRoomSummary[]
}
export type LobbyDelta = {
  epoch: string
  previousSequence: number
  sequence: number
  serverTime: number
  coalescedMs: number
  upsert: PublicRoomSummary[]
  removed: string[]
}

export type CaroGameState = {
  startsAt?: number
  lastSkippedTurn?: { socketId: string; nickname: string; at: number; automaticMove?: string }
  turnDeadlineAt?: number
  turnSeconds?: number
  history?: Array<{ row: number; col: number; mark: Stone }>
  clock?: { remaining: Record<Stone, number>; lastTick: number; incrementMs: number }
  drawOffer?: string | null
  undoOffer?: string | null
  board: Array<Array<Stone | null>>
  currentTurn: Stone
  moveCount: number
  winner: Stone | 'DRAW' | null
  winningLine: Coord[] | null
  lastMove: { row: number; col: number; mark: Stone } | null
  players: {
    X: { socketId: string; nickname: string }
    O: { socketId: string; nickname: string }
  }
}

export type DrawStroke = {
  /** Same value for every batch of one pen press. */
  id?: string
  /** Flood-fills from the single point instead of drawing a line. */
  fill?: boolean
  points: Array<{ x: number; y: number }>
  color: string
  size: number
}

export type PictionaryPublicState = {
  hint?: string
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
  /** Set between rounds: the new round accepts nothing before this moment. */
  startsAt?: string
  lastRound?: { correct: number; total: number }
  /** Sent to the drawer only, while the word can still be swapped. */
  choices?: string[]
  /** How many finished drawings can be viewed after the game. */
  drawings?: number
}

export type PictionaryDrawing = { word: string; drawer: string; strokes: DrawStroke[] }

export type ChessState = {
  startsAt?: number
  turnTimeout?: 'LOSS' | 'SKIP'
  lastSkippedTurn?: { socketId: string; nickname: string; at: number; automaticMove?: string }
  turnDeadlineAt?: number
  turnSeconds?: number
  fen: string
  pgn: string
  moves: string[]
  turn: 'w' | 'b'
  check: boolean
  winner: 'w' | 'b' | 'DRAW' | null
  reason: string | null
  players: { w: { socketId: string; nickname: string }; b: { socketId: string; nickname: string } }
  remaining: { w: number; b: number }
  incrementMs: number
  lastTick: number
  drawOffer: string | null
}
export type PlayerInfo = {
  botProfileId?: string
  botElo?: number
  rating?: number
  placementPlayed?: number
  difficulty?: 'easy' | 'medium' | 'hard'
  ready?: boolean
  /** Epoch ms when a casual bot will press ready (1–3s after being added). */
  botReadyAt?: number
  connected?: boolean
  accountId?: string
  registered?: boolean
  isBot?: boolean
  muted?: boolean
  socketId: string
  nickname: string
  joinedAt: string
  /** Cloudinary media path of the assigned default avatar (bots; humans resolve via account appearance). */
  avatarPath?: string
}

export type ChatMessage = {
  reactions?: Record<string, number>
  selfReactions?: string[]
  kind?: string
  id: string
  senderSocketId: string
  nickname: string
  text: string
  sentAt: string
}

export type ActiveRoom = {
  ratingResults?: Array<{ socketId: string; before: number; after: number; placementPlayed: number }>
  matchmakingManaged?: boolean
  /** Ranked accept window: humans must press ready before this epoch-ms deadline. */
  readyDeadlineAt?: number
  matchScore?: MatchScore
  finishReason?: string
  hasPassword?: boolean
  version?: number
  id?: string
  matchId?: string
  chessState?: ChessState | null
  unoState?: import('./uno.js').UnoPublicState | null
  meoState?: import('./meono.js').MeoView | null
  xiangqiState?: import('./xiangqi.js').XiangqiState | null
  spectators?: PlayerInfo[]
  settings?: {
    locked: boolean
    allowSpectators: boolean
    readyRequired: boolean
    turnSeconds?: number
    timeSeconds: number
    increment: number
    mode: 'CASUAL' | 'RANKED'
    chessPool?: import('./chess.js').ChessPool
    xiangqiVariant?: import('./xiangqi.js').XiangqiVariant
    /** Xu stake per player for CASUAL CARO/CHESS/XIANGQI rooms (absent in RANKED/Pictionary). */
    xuStake?: number
    /** Account ids that have accepted (escrowed) the current xuStake. */
    xuAcceptedBy?: string[]
    /** Explicit bot-practice rooms (hub "Đấu AI") are free: no stake, no Xu gate. */
    botPractice?: boolean
    allowUndo?: boolean
    wordSetKey?: string
    roundSeconds?: number
    /** Turns each player draws in one Pictionary game (1–3). */
    pictionaryLaps?: number
    /** Limits the word bank when no topic pack is chosen. */
    pictionaryLevel?: 'easy' | 'medium' | 'hard'
  }
  code: string
  name: string
  game: RoomInput['game']
  visibility: RoomInput['visibility']
  status: 'WAITING' | 'PLAYING'
  maxPlayers: number
  hostSocketId: string
  players: PlayerInfo[]
  messages: ChatMessage[]
  caroState: CaroGameState | null
  pictionaryState: PictionaryPublicState | null
  createdAt: string
}

/** The player confirms these server-provided terms before taking a seat against AI. */
export type VirtualJoinTerms = {
  virtualRoom: true
  roomId: string
  game: GameKey
  botPractice: boolean
  xuStake: number
}

export type PublicRoomSummary = {
  virtualRoom?: boolean
  botPractice?: boolean
  xuStake?: number
  status?: 'WAITING' | 'PLAYING'
  allowSpectators?: boolean
  spectatorCount?: number
  hasPassword?: boolean
  locked?: boolean
  mode?: 'CASUAL' | 'RANKED'
  timeSeconds?: number
  increment?: number
  turnSeconds?: number
  chessPool?: import('./chess.js').ChessPool
  xiangqiVariant?: import('./xiangqi.js').XiangqiVariant
  roundSeconds?: number
  code: string
  name: string
  game: RoomInput['game']
  playerCount: number
  maxPlayers: number
  hostNickname: string
  /** Host bot/rating Elo when known (system-seeded rooms), for the lobby card badge. */
  hostElo?: number
  hostAvatarPath?: string
  opponentNickname?: string
  opponentAvatarPath?: string
  /** First players (join order, max 6) for lobby cards that show a full
   *  seat row instead of the two-player VS layout (UNO tables). */
  playerPreviews?: Array<{ nickname: string; avatarPath?: string; isHost?: boolean }>
  botVsBot?: boolean
  createdAt: string
}

export type CaroPlayerPair = CaroGameState['players']
export type RoomSettings = NonNullable<ActiveRoom['settings']>

export type MatchScore = {
  game: GameKey
  players: Array<{ socketId: string; nickname: string; wins: number }>
  draws: number
  completed: number
  lastMatchId?: string
}
export type PlayerProgress = {
  xp: number
  level: number
  title: string
  played: number
  wins: number
  games: Array<{ game: GameKey; played: number; wins: number; losses: number; draws: number }>
  days: Array<{ date: string; played: number }>
  current: number
  best: number
}
