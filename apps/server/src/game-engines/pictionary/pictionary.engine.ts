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
const GUESSER_TIER_POINTS = [100, 80, 60] as const
const MIN_GUESSER_POINTS = 50

export type StrokePoint = {
  x: number
  y: number
}

export type DrawStroke = {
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
}

export type PictionaryAction =
  | { type: 'stroke'; stroke: DrawStroke }
  | { type: 'clear' }
  | { type: 'guess'; text: string }

const WORDS_PATH = fileURLToPath(new URL('./data/words.vi.json', import.meta.url))

let cachedWords: string[] | null = null

export function loadVietnameseWords(): string[] {
  if (cachedWords) return cachedWords
  const parsed = JSON.parse(readFileSync(WORDS_PATH, 'utf8')) as Record<string, string[]>
  const all: string[] = []
  for (const list of Object.values(parsed)) {
    for (const word of list) {
      if (typeof word === 'string' && word.trim()) {
        all.push(word.trim())
      }
    }
  }
  cachedWords = all
  return all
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

function pickNextWord(usedWords: string[], pack?: string[]): string {
  const bank = pack?.length ? pack : loadVietnameseWords()
  const usedSet = new Set(usedWords)
  const candidates = bank.filter((word) => !usedSet.has(word))
  const pool = candidates.length > 0 ? candidates : bank
  return pool[randomInt(pool.length)]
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

export const pictionaryEngine = {
  onStart(
    players: PictionaryPlayer[],
    options?: { words?: string[]; seconds?: number }
  ): PictionaryGameState {
    const turnOrder = players.map((player) => ({ ...player }))
    const firstWord = pickNextWord([], options?.words)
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
      wordPack: options?.words,
      usedWords: [firstWord],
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

    if (action.type === 'stroke') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được gửi nét vẽ.' }
      }
      if (state.strokes.length >= MAX_STROKES_PER_ROUND) {
        return { ok: false, error: 'Đã đạt giới hạn nét vẽ tối đa cho vòng này.' }
      }
      const next: PictionaryGameState = {
        ...state,
        strokes: [
          ...state.strokes,
          {
            color: action.stroke.color,
            size: action.stroke.size,
            points: action.stroke.points.map((pt) => ({ ...pt }))
          }
        ]
      }
      return { ok: true, state: next }
    }

    if (action.type === 'clear') {
      if (socketId !== state.drawerSocketId) {
        return { ok: false, error: 'Chỉ người vẽ mới được xóa bảng vẽ.' }
      }
      return { ok: true, state: { ...state, strokes: [] } }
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

    if (nextRoundIndex >= state.totalRounds) {
      const finishedState: PictionaryGameState = {
        ...state,
        status: 'FINISHED',
        revealedWord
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
    const nextWord = pickNextWord(state.usedWords, state.wordPack)
    const nextState: PictionaryGameState = {
      ...state,
      status: 'DRAWING',
      roundIndex: nextRoundIndex,
      drawerSocketId: nextDrawer.socketId,
      drawerNickname: nextDrawer.nickname,
      roundEndsAt: new Date(Date.now() + state.roundDurationSec * 1000).toISOString(),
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

  getPublicState(state: PictionaryGameState, viewerSocketId: string): PictionaryPublicState {
    const canSeeSecret = state.status !== 'DRAWING' || viewerSocketId === state.drawerSocketId
    const elapsed =
      state.roundDurationSec - Math.max(0, (Date.parse(state.roundEndsAt) - Date.now()) / 1000)
    const letters = [...state.secretWord].filter((char) => char !== ' ').length
    const revealed = Math.min(
      letters - 1,
      elapsed >= state.roundDurationSec * 0.75 ? 2 : elapsed >= state.roundDurationSec * 0.5 ? 1 : 0
    )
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
        color: stroke.color,
        size: stroke.size,
        points: stroke.points.map((pt) => ({ ...pt }))
      })),
      scores: cloneScores(state.scores),
      guessedSocketIds: [...state.guessedSocketIds],
      revealedWord: state.revealedWord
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
