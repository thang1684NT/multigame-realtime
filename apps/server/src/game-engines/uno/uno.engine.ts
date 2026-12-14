import { randomInt } from 'node:crypto'
import {
  UNO_CALL_WINDOW_MS,
  UNO_CARDS_PER_PLAYER,
  UNO_TURN_SECONDS,
  type UnoAction,
  type UnoCard,
  type UnoColor,
  type UnoPublicState
} from '@multigame/contracts/uno'
import type { UnoActionResult, UnoGameState, UnoPlayerRef } from './uno.types.js'

export { UNO_CALL_WINDOW_MS, UNO_TURN_SECONDS } from '@multigame/contracts/uno'
export type { UnoGameState, UnoPlayerRef } from './uno.types.js'

const COLORS: UnoColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE']

type Rng = (maxExclusive: number) => number

const cryptoRng: Rng = (max) => randomInt(max)

/** Fisher-Yates shuffle returning a new array (server-authoritative randomness). */
export function shuffleCards<T>(cards: T[], rng: Rng = cryptoRng): T[] {
  const result = [...cards]
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng(i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * Standard 108-card deck composition (mirrors the asset pack's deck.ts):
 * per color one 0, two each of 1-9, two each of Skip/Reverse/Draw Two;
 * four Wild and four Wild Draw Four.
 */
export function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = []
  let seq = 0
  const push = (color: UnoCard['color'], type: UnoCard['type'], value: number | null) =>
    deck.push({ id: `c${seq++}`, color, type, value })
  for (const color of COLORS) {
    push(color, 'NUMBER', 0)
    for (let n = 1; n <= 9; n++) {
      push(color, 'NUMBER', n)
      push(color, 'NUMBER', n)
    }
    for (const type of ['SKIP', 'REVERSE', 'DRAW_TWO'] as const) {
      push(color, type, null)
      push(color, type, null)
    }
  }
  for (let i = 0; i < 4; i++) push('WILD', 'WILD', null)
  for (let i = 0; i < 4; i++) push('WILD', 'WILD_DRAW_FOUR', null)
  return deck
}

export function isWildCard(card: UnoCard): boolean {
  return card.type === 'WILD' || card.type === 'WILD_DRAW_FOUR'
}

export function unoCardPoints(card: UnoCard): number {
  if (card.type === 'NUMBER') return card.value ?? 0
  return isWildCard(card) ? 50 : 20
}

export function unoHandPoints(hand: UnoCard[]): number {
  return hand.reduce((sum, card) => sum + unoCardPoints(card), 0)
}

/** A card is playable when it is wild, matches current color, or matches the top card's number/action. */
export function canPlayUno(card: UnoCard, top: UnoCard | null, currentColor: UnoColor | null): boolean {
  if (isWildCard(card)) return true
  if (!top) return true
  if (card.color !== 'WILD' && currentColor && card.color === currentColor) return true
  if (card.type === 'NUMBER' && top.type === 'NUMBER') return card.value === top.value
  return card.type === top.type
}

function cloneState(state: UnoGameState): UnoGameState {
  return structuredClone(state)
}

function topCard(state: UnoGameState): UnoCard | null {
  return state.discardPile[state.discardPile.length - 1] ?? null
}

function activeOrder(state: UnoGameState, inactive: ReadonlySet<string>): string[] {
  return state.order.filter((socketId) => !inactive.has(socketId))
}

/**
 * Advance `steps` active seats from the current index in the current direction.
 * Inactive (disconnected) seats are skipped without consuming a step.
 */
function advanceIndex(state: UnoGameState, steps: number, inactive: ReadonlySet<string>): number {
  const count = state.order.length
  if (!count) return 0
  let index = state.currentIndex
  let remaining = steps
  let guard = count * (steps + 1) + count
  while (remaining > 0 && guard-- > 0) {
    index = (index + state.direction + count) % count
    if (!inactive.has(state.order[index])) remaining--
  }
  return index
}

function drawFromPile(state: UnoGameState, count: number, rng: Rng = cryptoRng): UnoCard[] {
  const drawn: UnoCard[] = []
  for (let i = 0; i < count; i++) {
    if (!state.drawPile.length) {
      // Reshuffle the discard pile (keeping the top card) back into the draw pile.
      if (state.discardPile.length <= 1) break
      const top = state.discardPile.pop()!
      state.drawPile = shuffleCards(state.discardPile, rng)
      state.discardPile = [top]
    }
    const card = state.drawPile.pop()
    if (card) drawn.push(card)
  }
  return drawn
}

function setNextTurn(state: UnoGameState, now: number, inactive: ReadonlySet<string>, steps = 1): void {
  state.currentIndex = advanceIndex(state, steps, inactive)
  state.drawnCardId = null
  state.turnDeadlineAt = now + state.turnSeconds * 1000
}

function computePlacements(state: UnoGameState, winnerSocketId: string) {
  const departed = new Set(state.departedSocketIds)
  const others = state.order
    .filter((socketId) => socketId !== winnerSocketId)
    .map((socketId) => ({
      socketId,
      handPoints: unoHandPoints(state.hands[socketId] ?? []),
      cardCount: (state.hands[socketId] ?? []).length,
      departed: departed.has(socketId)
    }))
    .sort((a, b) => Number(a.departed) - Number(b.departed) || a.cardCount - b.cardCount || a.handPoints - b.handPoints)
  const placements = [
    { socketId: winnerSocketId, place: 1, handPoints: 0 },
    ...others.map((entry, index) => ({ socketId: entry.socketId, place: index + 2, handPoints: entry.handPoints }))
  ]
  const awardPoints = others.reduce((sum, entry) => sum + entry.handPoints, 0)
  return { placements, awardPoints }
}

function finishGame(state: UnoGameState, winnerSocketId: string): void {
  const { placements, awardPoints } = computePlacements(state, winnerSocketId)
  state.status = 'FINISHED'
  state.winnerSocketId = winnerSocketId
  state.placements = placements
  state.awardPoints = awardPoints
  state.unoWindow = null
  state.drawnCardId = null
}

/** Expire a pending UNO call window: an uncalled one-card hand draws two penalty cards. */
function expireUnoWindow(state: UnoGameState, now: number): boolean {
  if (!state.unoWindow || now < state.unoWindow.expiresAt) return false
  const socketId = state.unoWindow.socketId
  state.unoWindow = null
  const hand = state.hands[socketId]
  if (hand && hand.length === 1) {
    hand.push(...drawFromPile(state, 2))
    state.unoCalledSocketIds = state.unoCalledSocketIds.filter((id) => id !== socketId)
    state.lastAction = { socketId, type: 'unoPenalty', at: now }
    return true
  }
  return false
}

export type UnoStartOptions = {
  startsAt?: number
  turnSeconds?: number
  /** Deterministic RNG for tests/simulations. */
  rng?: Rng
}

export function startUno(players: UnoPlayerRef[], options: UnoStartOptions = {}): UnoGameState {
  if (players.length < 2 || players.length > 6) throw new Error('UNO cần từ 2 đến 6 người chơi.')
  const rng = options.rng ?? cryptoRng
  const deck = shuffleCards(createUnoDeck(), rng)
  const hands: Record<string, UnoCard[]> = {}
  for (const player of players) hands[player.socketId] = []
  for (let round = 0; round < UNO_CARDS_PER_PLAYER; round++)
    for (const player of players) {
      const card = deck.pop()
      if (card) hands[player.socketId].push(card)
    }
  // Flip a starting card; redraw while it is a wild (action starters are redrawn too for a clean start).
  let starter = deck.pop()!
  while (starter.type !== 'NUMBER') {
    deck.unshift(starter)
    const reshuffled = shuffleCards(deck, rng)
    deck.splice(0, deck.length, ...reshuffled)
    starter = deck.pop()!
  }
  const startsAt = options.startsAt ?? Date.now()
  const turnSeconds = options.turnSeconds ?? UNO_TURN_SECONDS
  return {
    status: 'PLAYING',
    startsAt,
    turnSeconds,
    turnDeadlineAt: startsAt + turnSeconds * 1000,
    order: players.map((player) => player.socketId),
    nicknames: Object.fromEntries(players.map((player) => [player.socketId, player.nickname])),
    hands,
    drawPile: deck,
    discardPile: [starter],
    currentColor: starter.color as UnoColor,
    direction: 1,
    // First player is drawn at random — never seat 0 (the host) by default.
    currentIndex: rng(players.length),
    drawnCardId: null,
    unoWindow: null,
    unoCalledSocketIds: [],
    winnerSocketId: null,
    departedSocketIds: [],
    placements: null,
    awardPoints: 0,
    turnCount: 0,
    lastAction: null
  }
}

function fail(error: string): UnoActionResult {
  return { ok: false, error }
}

export function unoOnAction(
  inputState: UnoGameState,
  actor: string,
  action: UnoAction,
  options: { now?: number; inactive?: ReadonlySet<string>; rng?: Rng } = {}
): UnoActionResult {
  const now = options.now ?? Date.now()
  const state = cloneState(inputState)
  const inactive = new Set<string>([...(options.inactive ?? []), ...state.departedSocketIds])
  if (state.status === 'FINISHED') return fail('Ván MỘT! đã kết thúc.')
  if (now < state.startsAt) return fail('Đang đếm ngược. Sẵn sàng nhé!')
  expireUnoWindow(state, now)
  const hand = state.hands[actor]
  if (!hand) return fail('Bạn không phải người chơi trong ván này.')

  if (action.type === 'callUno') {
    if (!state.unoWindow || state.unoWindow.socketId !== actor)
      return fail('Chưa đến lúc hô MỘT! hoặc bạn đã hô rồi.')
    if (now >= state.unoWindow.expiresAt) return fail('Đã hết thời gian hô MỘT!.')
    if (hand.length !== 1) return fail('Chỉ hô MỘT! khi còn đúng một lá bài.')
    state.unoWindow = null
    if (!state.unoCalledSocketIds.includes(actor)) state.unoCalledSocketIds.push(actor)
    state.lastAction = { socketId: actor, type: 'callUno', at: now }
    return { ok: true, state }
  }

  const currentSocketId = state.order[state.currentIndex]
  if (actor !== currentSocketId) return fail('Chưa đến lượt của bạn.')

  if (action.type === 'draw') {
    if (state.drawnCardId) return fail('Bạn đã rút bài trong lượt này.')
    const drawn = drawFromPile(state, 1, options.rng)
    if (drawn[0]) {
      hand.push(drawn[0])
      state.drawnCardId = drawn[0].id
      if (state.unoWindow?.socketId === actor) state.unoWindow = null
      state.unoCalledSocketIds = state.unoCalledSocketIds.filter((id) => id !== actor)
    }
    state.lastAction = { socketId: actor, type: 'draw', at: now }
    return { ok: true, state }
  }

  if (action.type === 'pass') {
    if (!state.drawnCardId) return fail('Hãy rút một lá bài trước khi bỏ lượt.')
    state.lastAction = { socketId: actor, type: 'pass', at: now }
    setNextTurn(state, now, inactive, 1)
    return { ok: true, state }
  }

  // play
  const cardIndex = hand.findIndex((card) => card.id === action.cardId)
  if (cardIndex < 0) return fail('Bạn không có lá bài này trong tay.')
  const card = hand[cardIndex]
  if (state.drawnCardId && card.id !== state.drawnCardId)
    return fail('Chỉ được đánh lá bài vừa rút trong lượt này.')
  const wild = isWildCard(card)
  if (wild && !action.chosenColor) return fail('Hãy chọn màu khi đánh lá đặc biệt.')
  if (!wild && action.chosenColor) return fail('Chỉ lá đặc biệt mới chọn màu được.')
  const top = topCard(state)
  if (!canPlayUno(card, top, state.currentColor)) return fail('Lá bài này không khớp với lá trên cùng.')

  hand.splice(cardIndex, 1)
  state.discardPile.push(card)
  state.turnCount++
  state.unoCalledSocketIds = state.unoCalledSocketIds.filter((id) => id !== actor)
  state.lastAction = {
    socketId: actor,
    type: 'play',
    cardId: card.id,
    ...(wild && action.chosenColor ? { chosenColor: action.chosenColor } : {}),
    at: now
  }

  const activeCount = activeOrder(state, inactive).length
  let steps = 1
  if (card.type === 'SKIP') {
    steps = 2
  } else if (card.type === 'REVERSE') {
    if (activeCount === 2) steps = 2
    else state.direction = (state.direction * -1) as 1 | -1
  } else if (card.type === 'DRAW_TWO' || card.type === 'WILD_DRAW_FOUR') {
    const victimIndex = advanceIndex(state, 1, inactive)
    const victimId = state.order[victimIndex]
    state.hands[victimId]?.push(...drawFromPile(state, card.type === 'DRAW_TWO' ? 2 : 4, options.rng))
    steps = 2
  }
  state.currentColor = wild ? (action.chosenColor as UnoColor) : (card.color as UnoColor)

  if (hand.length === 0) {
    finishGame(state, actor)
    return { ok: true, state }
  }
  if (hand.length === 1) {
    state.unoWindow = { socketId: actor, expiresAt: now + UNO_CALL_WINDOW_MS }
  } else if (state.unoWindow?.socketId === actor) {
    state.unoWindow = null
  }
  setNextTurn(state, now, inactive, steps)
  return { ok: true, state }
}

/**
 * Timeout handling: expire the UNO call window, auto-draw/pass a player who ran
 * out of turn time, and finish the game when a single active seat remains.
 */
export function tickUno(
  inputState: UnoGameState,
  options: { now?: number; inactive?: ReadonlySet<string>; rng?: Rng } = {}
): UnoGameState {
  const now = options.now ?? Date.now()
  const state = cloneState(inputState)
  const inactive = new Set<string>([...(options.inactive ?? []), ...state.departedSocketIds])
  if (state.status === 'FINISHED' || now < state.startsAt) return state
  expireUnoWindow(state, now)
  const active = activeOrder(state, inactive)
  if (active.length === 1 && state.order.length > 1) {
    finishGame(state, active[0])
    return state
  }
  if (now >= state.turnDeadlineAt) {
    const currentId = state.order[state.currentIndex]
    const hand = state.hands[currentId]
    if (hand && !state.drawnCardId) {
      const drawn = drawFromPile(state, 1, options.rng)
      if (drawn[0]) {
        hand.push(drawn[0])
        if (state.unoWindow?.socketId === currentId) state.unoWindow = null
      }
    }
    state.lastAction = { socketId: currentId, type: 'timeout', at: now }
    setNextTurn(state, now, inactive, 1)
  }
  return state
}

export function unoPublicState(
  state: UnoGameState,
  viewerSocketId: string,
  inactiveInput: ReadonlySet<string> = new Set()
): UnoPublicState {
  const inactive = new Set<string>([...inactiveInput, ...state.departedSocketIds])
  const currentSocketId = state.status === 'FINISHED' ? null : (state.order[state.currentIndex] ?? null)
  const isCurrentViewer = viewerSocketId === currentSocketId
  return {
    status: state.status,
    startsAt: state.startsAt,
    turnSeconds: state.turnSeconds,
    turnDeadlineAt: state.turnDeadlineAt,
    hand: state.hands[viewerSocketId] ? structuredClone(state.hands[viewerSocketId]) : [],
    seats: state.order.map((socketId) => ({
      socketId,
      nickname: state.nicknames[socketId] ?? socketId,
      cardCount: (state.hands[socketId] ?? []).length,
      connected: !inactive.has(socketId)
    })),
    drawPileCount: state.drawPile.length,
    discardTop: topCard(state) ? structuredClone(topCard(state)) : null,
    currentColor: state.currentColor,
    direction: state.direction,
    currentSocketId,
    drawnCardId: isCurrentViewer ? state.drawnCardId : null,
    unoWindow: state.unoWindow ? { ...state.unoWindow } : null,
    unoCalledSocketIds: [...state.unoCalledSocketIds].filter((id) => (state.hands[id] ?? []).length === 1),
    winnerSocketId: state.winnerSocketId,
    placements: state.placements ? structuredClone(state.placements) : null,
    awardPoints: state.awardPoints,
    turnCount: state.turnCount,
    lastAction: state.lastAction ? { ...state.lastAction } : null
  }
}

/** Finish a round immediately with the given winner (used when a bot seat fails). */
export function finishUnoGame(inputState: UnoGameState, winnerSocketId: string): UnoGameState {
  const state = cloneState(inputState)
  if (state.status !== 'FINISHED') finishGame(state, winnerSocketId)
  return state
}

export function unoCurrentSocketId(state: UnoGameState): string | null {
  return state.status === 'FINISHED' ? null : (state.order[state.currentIndex] ?? null)
}

export function unoIsFinished(state: UnoGameState): boolean {
  return state.status === 'FINISHED'
}

export function unoGetResult(state: UnoGameState) {
  return {
    winnerSocketId: state.winnerSocketId,
    placements: state.placements ? structuredClone(state.placements) : null,
    awardPoints: state.awardPoints
  }
}

export const unoEngine = {
  onStart: startUno,
  onAction: unoOnAction,
  tick: tickUno,
  getPublicState: unoPublicState,
  getResult: unoGetResult,
  isFinished: unoIsFinished
}
