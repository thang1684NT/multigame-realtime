import type { PictionaryPublicState } from '@multigame/contracts'
import { randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export type { PictionaryPublicState } from '@multigame/contracts'

export const PICTIONARY_MIN_PLAYERS = 3
export const PICTIONARY_MAX_PLAYERS = 8
export const PICTIONARY_ROUND_SECONDS = 80
export const DRAWER_BONUS_POINTS = 30
export const MAX_STROKES_PER_ROUND = 500
export const MAX_POINTS_PER_ROUND = 12_000
export const PICTIONARY_BREAK_SECONDS = 5
/** A turn with nothing drawn after this long is passed on; sooner if the drawer is offline. */
export const PICTIONARY_IDLE_SECONDS = 20
export const PICTIONARY_OFFLINE_SECONDS = 8
export const MAX_FILLS_PER_ROUND = 40
const WORD_CHOICES = 3
const MAX_SAVED_POINTS = 900
const GUESSER_TIER_POINTS = [100, 80, 60] as const
const MIN_GUESSER_POINTS = 50

export type StrokePoint = {
  x: number
  y: number
}

export type DrawStroke = {
  id?: string
  /** Flood-fills from the single point instead of drawing a line. */
  fill?: boolean
  points: StrokePoint[]
  color: string
  size: number
}

export type ScoreEntry = {
  socketId: string
  nickname: string
  score: number
}

export type PictionaryPlayer = {
  socketId: string
  nickname: string
}

export type PictionaryGameState = {
  status: 'DRAWING' | 'ROUND_END' | 'FINISHED'
  roundIndex: number
  totalRounds: number
  turnOrder: PictionaryPlayer[]
  drawerSocketId: string
  drawerNickname: string
  roundDurationSec: number
  roundEndsAt: string
  secretWord: string
  wordPack?: string[]
  usedWords: string[]
  strokes: DrawStroke[]
  scores: Record<string, { nickname: string; score: number }>
  guessedSocketIds: string[]
  fastGuessedSocketIds?: string[]
  revealedWord: string | null
  /** Set between rounds: the new round accepts nothing before this moment. */
  startsAt?: string
  lastRound?: { correct: number; total: number }
  /** Words the drawer may swap to before drawing; `secretWord` is already one of them. */
  choices?: string[]
  /** Set by the first stroke of a round and never cleared by "clear". */
  drawn?: boolean
  gallery?: SavedDrawing[]
}

export type SavedDrawing = { word: string; drawer: string; strokes: DrawStroke[] }

export type PictionaryAction =
  | { type: 'stroke'; stroke: DrawStroke }
  | { type: 'clear' }
  | { type: 'undo' }
  | { type: 'choose'; word: string }
  | { type: 'guess'; text: string }

export type PictionaryLevel = 'easy' | 'medium' | 'hard'

function readWordFile(name: string) {
  const path = fileURLToPath(new URL('./data/' + name, import.meta.url))
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, string[]>
  return Object.fromEntries(
    Object.entries(parsed).map(([key, list]) => [key, list.filter((word) => typeof word === 'string' && word.trim()).map((word) => word.trim())])
  )
}

let cachedLevels: Record<PictionaryLevel, string[]> | null = null

/** The topic word file is all everyday things, so it counts as easy alongside the levelled extras. */
function wordLevels() {
  if (cachedLevels) return cachedLevels
  const topics = Object.values(readWordFile('words.vi.json')).flat()
  const more = readWordFile('words-more.vi.json')
  cachedLevels = { easy: [...topics, ...(more.de ?? [])], medium: more.vua ?? [], hard: more.kho ?? [] }
  return cachedLevels
}

export function wordsForLevel(level: PictionaryLevel): string[] {
  return wordLevels()[level]
}

export function loadVietnameseWords(): string[] {
  const { easy, medium, hard } = wordLevels()
  return [...easy, ...medium, ...hard]
}

export function normalizeVietnamese(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/** Distinct words for one turn, preferring those not drawn yet. */
function pickWords(usedWords: string[], pack?: string[]): string[] {
  const bank = pack?.length ? pack : loadVietnameseWords()
  const usedSet = new Set(usedWords)
  const fresh = bank.filter((word) => !usedSet.has(word))
  const pool = [...(fresh.length >= WORD_CHOICES ? fresh : bank)]
  const picked: string[] = []
  while (picked.length < WORD_CHOICES && pool.length) picked.push(pool.splice(randomInt(pool.length), 1)[0]!)
  return picked
}

/** A lighter copy of a finished drawing: a gallery of full-rate strokes would be megabytes. */
function compactStrokes(strokes: DrawStroke[]): DrawStroke[] {
  const spaced = strokes.map(({ color, size, points, fill }) => {
    const kept = [points[0]!]
    for (const point of points.slice(1)) {
      const last = kept.at(-1)!
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.006 || point === points.at(-1)) kept.push(point)
    }
    return { color, size, points: kept, ...(fill ? { fill } : {}) }
  })
  const total = spaced.reduce((sum, stroke) => sum + stroke.points.length, 0)
  const step = Math.ceil(total / MAX_SAVED_POINTS)
  if (step <= 1) return spaced
  return spaced.map((stroke) => ({
    ...stroke,
    points: stroke.points.filter((_, index) => index % step === 0 || index === stroke.points.length - 1)
  }))
}

function cloneScores(
  scores: Record<string, { nickname: string; score: number }>
): Record<string, { nickname: string; score: number }> {
  const copy: Record<string, { nickname: string; score: number }> = {}
  for (const [key, entry] of Object.entries(scores)) {
    copy[key] = { ...entry }
  }
  return copy
}

function buildScoreboard(
  scores: Record<string, { nickname: string; score: number }>
): ScoreEntry[] {
  return Object.entries(scores)
    .map(([socketId, info]) => ({ socketId, nickname: info.nickname, score: info.score }))
    .sort(
      (left, right) => right.score - left.score || left.nickname.localeCompare(right.nickname, 'vi')
    )
}

/** How many letters the clock has unlocked so far: one at half time, two at three quarters. */
export function pictionaryHintStage(
  state: Pick<PictionaryGameState, 'roundEndsAt' | 'roundDurationSec'>,
  now = Date.now()
) {
  const elapsed = state.roundDurationSec - Math.max(0, (Date.parse(state.roundEndsAt) - now) / 1000)
  return elapsed >= state.roundDurationSec * 0.75 ? 2 : elapsed >= state.roundDurationSec * 0.5 ? 1 : 0
}

export const pictionaryEngine = {
  onStart(
    players: PictionaryPlayer[],
    options?: { words?: string[]; seconds?: number; laps?: number; avoid?: string[] }
  ): PictionaryGameState {
    // Everyone takes one turn per lap, in the same order.
    const turnOrder = Array.from({ length: options?.laps ?? 1 }, () => players.map((player) => ({ ...player }))).flat()
    // Words from the game just played, so a rematch brings fresh ones.
    const played = (options?.avoid ?? []).slice(-200)
    const choices = pickWords(played, options?.words)
    const firstWord = choices[0]!
    const scores: Record<string, { nickname: string; score: number }> = {}
    for (const player of turnOrder) {
      scores[player.socketId] = { nickname: player.nickname, score: 0 }
    }
    const drawer = turnOrder[0]
    return {
      status: 'DRAWING',
      roundIndex: 0,
      totalRounds: turnOrder.length,
      turnOrder,
      drawerSocketId: drawer.socketId,
      drawerNickname: drawer.nickname,
      roundDurationSec: options?.seconds ?? PICTIONARY_ROUND_SECONDS,
      roundEndsAt: new Date(
        Date.now() + (options?.seconds ?? PICTIONARY_ROUND_SECONDS) * 1000
      ).toISOString(),
      secretWord: firstWord,
      choices,
      gallery: [],
      wordPack: options?.words,
      usedWords: [...played, firstWord],
      strokes: [],
      scores,
      guessedSocketIds: [],
      revealedWord: null
    }
  },

  onAction(
    state: PictionaryGameState,
    socketId: string,
    action: PictionaryAction
  ):
    | { ok: true; state: PictionaryGameState; correct?: boolean; pointsEarned?: number }
    | { ok: false; error: string } {
    if (state.status !== 'DRAWING' || Date.now() >= Date.parse(state.roundEndsAt)) {
      return { ok: false, error: 'Vòng vẽ hiện tại đã kết thúc.' }
    }
    // Choosing is allowed during the break, so it is checked before the round opens.
    if (action.type === 'choose') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được chọn từ.' }
      }
      if (state.drawn || state.guessedSocketIds.length || !state.choices?.includes(action.word)) {
        return { ok: false, error: 'Không đổi từ được nữa.' }
      }
      const usedWords = [...state.usedWords.slice(0, -1), action.word]
      return { ok: true, state: { ...state, secretWord: action.word, usedWords } }
    }
    if (state.startsAt && Date.now() < Date.parse(state.startsAt)) {
      return { ok: false, error: 'Vòng mới chưa bắt đầu.' }
    }

    if (action.type === 'stroke') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được gửi nét vẽ.' }
      }
      const { id, color, size, fill } = action.stroke
      const last = state.strokes.at(-1)
      // Later batches of the same pen press extend its stroke instead of using up another one.
      const continued = !fill && id && last?.id === id && !last.fill && last.color === color && last.size === size ? last : null
      let points = action.stroke.points.map((pt) => ({ ...pt }))
      const end = continued?.points.at(-1)
      if (end && points[0]?.x === end.x && points[0]?.y === end.y) points = points.slice(1)
      const kept = state.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0)
      if (
        (!continued && state.strokes.length >= MAX_STROKES_PER_ROUND) ||
        (fill && state.strokes.filter((stroke) => stroke.fill).length >= MAX_FILLS_PER_ROUND) ||
        kept + points.length > MAX_POINTS_PER_ROUND
      ) {
        return { ok: false, error: 'Đã đạt giới hạn nét vẽ tối đa cho vòng này.' }
      }
      const stroke: DrawStroke = {
        ...(id ? { id } : {}),
        ...(fill ? { fill } : {}),
        color,
        size,
        points: continued ? [...continued.points, ...points] : points
      }
      const strokes = continued ? [...state.strokes.slice(0, -1), stroke] : [...state.strokes, stroke]
      return { ok: true, state: { ...state, strokes, drawn: true } }
    }

    if (action.type === 'clear') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được xóa bảng vẽ.' }
      }
      return { ok: true, state: { ...state, strokes: [] } }
    }

    if (action.type === 'undo') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được hoàn tác.' }
      }
      // One stroke is one pen press, so this takes back exactly the last thing drawn.
      return { ok: true, state: { ...state, strokes: state.strokes.slice(0, -1) } }
    }

    if (socketId === state.drawerSocketId) {
      return { ok: false, error: 'Người vẽ không thể tự đoán từ khóa.' }
    }
    if (!state.scores[socketId]) {
      return { ok: false, error: 'Bạn không phải người chơi trong ván này.' }
    }
    if (state.guessedSocketIds.includes(socketId)) {
      return { ok: false, error: 'Bạn đã đoán đúng từ khóa vòng này rồi.' }
    }

    const isCorrect = normalizeVietnamese(action.text) === normalizeVietnamese(state.secretWord)
    if (!isCorrect) {
      return { ok: true, state, correct: false, pointsEarned: 0 }
    }

    const orderIndex = state.guessedSocketIds.length
    const speedPoints = Math.max(
      MIN_GUESSER_POINTS,
      Math.ceil(
        (100 * Math.max(0, Date.parse(state.roundEndsAt) - Date.now())) /
          (state.roundDurationSec * 1000)
      )
    )
    const guesserPoints = Math.min(
      GUESSER_TIER_POINTS[orderIndex] ?? MIN_GUESSER_POINTS,
      speedPoints
    )
    const nextScores = cloneScores(state.scores)
    nextScores[socketId].score += guesserPoints
    if (nextScores[state.drawerSocketId]) {
      nextScores[state.drawerSocketId].score += DRAWER_BONUS_POINTS
    }

    const nextState: PictionaryGameState = {
      ...state,
      scores: nextScores,
      guessedSocketIds: [...state.guessedSocketIds, socketId],
      fastGuessedSocketIds:
        guesserPoints >= 95
          ? [...(state.fastGuessedSocketIds ?? []), socketId]
          : state.fastGuessedSocketIds
    }
    return { ok: true, state: nextState, correct: true, pointsEarned: guesserPoints }
  },

  endCurrentRound(state: PictionaryGameState): {
    nextState: PictionaryGameState
    revealedWord: string
    finished: boolean
    nextDrawerNickname: string | null
    scoreboard: ScoreEntry[]
  } {
    const revealedWord = state.secretWord
    const scoreboard = buildScoreboard(state.scores)
    const nextRoundIndex = state.roundIndex + 1
    const gallery = state.strokes.length
      ? [...(state.gallery ?? []), { word: state.secretWord, drawer: state.drawerNickname, strokes: compactStrokes(state.strokes) }]
      : state.gallery
    const lastRound = {
      correct: state.guessedSocketIds.length,
      total: Object.keys(state.scores).filter((id) => id !== state.drawerSocketId).length
    }

    if (nextRoundIndex >= state.totalRounds) {
      const finishedState: PictionaryGameState = {
        ...state,
        status: 'FINISHED',
        revealedWord,
        startsAt: undefined,
        lastRound,
        choices: undefined,
        gallery
      }
      return {
        nextState: finishedState,
        revealedWord,
        finished: true,
        nextDrawerNickname: null,
        scoreboard
      }
    }

    const nextDrawer = state.turnOrder[nextRoundIndex]
    const choices = pickWords(state.usedWords, state.wordPack)
    const nextWord = choices[0]!
    const startsAt = Date.now() + PICTIONARY_BREAK_SECONDS * 1000
    const nextState: PictionaryGameState = {
      ...state,
      status: 'DRAWING',
      startsAt: new Date(startsAt).toISOString(),
      lastRound,
      choices,
      drawn: false,
      gallery,
      roundIndex: nextRoundIndex,
      drawerSocketId: nextDrawer.socketId,
      drawerNickname: nextDrawer.nickname,
      roundEndsAt: new Date(startsAt + state.roundDurationSec * 1000).toISOString(),
      secretWord: nextWord,
      usedWords: [...state.usedWords, nextWord],
      strokes: [],
      guessedSocketIds: [],
      revealedWord
    }
    return {
      nextState,
      revealedWord,
      finished: false,
      nextDrawerNickname: nextDrawer.nickname,
      scoreboard
    }
  },

  /** True once nobody listed in `present` is still trying to guess. */
  everyoneGuessed(state: PictionaryGameState, present: string[]) {
    const guessers = present.filter((id) => id !== state.drawerSocketId && state.scores[id])
    return guessers.length > 0 && guessers.every((id) => state.guessedSocketIds.includes(id))
  },

  /** Drops a player who left: no more turns for them and no place on the scoreboard. */
  removePlayer(state: PictionaryGameState, socketId: string): PictionaryGameState {
    // Turns already taken stay, so the round index keeps pointing at the same drawer.
    const turnOrder = state.turnOrder.filter(
      (player, index) => index <= state.roundIndex || player.socketId !== socketId
    )
    const scores = cloneScores(state.scores)
    delete scores[socketId]
    return {
      ...state,
      turnOrder,
      totalRounds: turnOrder.length,
      scores,
      guessedSocketIds: state.guessedSocketIds.filter((id) => id !== socketId)
    }
  },

  /** Someone who arrives mid-game starts on zero and draws after everybody else. */
  addPlayer(state: PictionaryGameState, player: PictionaryPlayer): PictionaryGameState {
    if (state.scores[player.socketId]) return state
    const turnOrder = [...state.turnOrder, { ...player }]
    return {
      ...state,
      turnOrder,
      totalRounds: turnOrder.length,
      scores: { ...cloneScores(state.scores), [player.socketId]: { nickname: player.nickname, score: 0 } }
    }
  },

  getPublicState(state: PictionaryGameState, viewerSocketId: string): PictionaryPublicState {
    const canSeeSecret = state.status !== 'DRAWING' || viewerSocketId === state.drawerSocketId
    const letters = [...state.secretWord].filter((char) => char !== ' ').length
    const revealed = Math.min(letters - 1, pictionaryHintStage(state))
    let index = 0
    const hint = [...state.secretWord]
      .map((char) => (char === ' ' ? ' ' : index++ < revealed ? char : '_'))
      .join(' ')
    return {
      hint,
      status: state.status,
      roundIndex: state.roundIndex,
      totalRounds: state.totalRounds,
      drawerSocketId: state.drawerSocketId,
      drawerNickname: state.drawerNickname,
      roundDurationSec: state.roundDurationSec,
      roundEndsAt: state.roundEndsAt,
      wordLength: state.secretWord.length,
      secretWord: canSeeSecret ? state.secretWord : null,
      strokes: state.strokes.map((stroke) => ({
        ...(stroke.fill ? { fill: true } : {}),
        color: stroke.color,
        size: stroke.size,
        points: stroke.points.map((pt) => ({ ...pt }))
      })),
      scores: cloneScores(state.scores),
      guessedSocketIds: [...state.guessedSocketIds],
      revealedWord: state.revealedWord,
      startsAt: state.startsAt,
      lastRound: state.lastRound,
      choices:
        state.status === 'DRAWING' && viewerSocketId === state.drawerSocketId && !state.drawn
          ? state.choices
          : undefined,
      drawings: state.gallery?.length ?? 0
    }
  },

  isFinished(state: PictionaryGameState): boolean {
    return state.status === 'FINISHED'
  },

  getResult(state: PictionaryGameState) {
    return {
      finished: state.status === 'FINISHED',
      scoreboard: buildScoreboard(state.scores)
    }
  }
}
