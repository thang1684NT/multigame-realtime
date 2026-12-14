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
import type { UnoActionResult, UnoCallWindow, UnoGameState, UnoPlayerRef } from './uno.types.js'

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

/** Pending calls in deadline order, including the legacy single-window state. */
export function unoCallWindows(state: UnoGameState): readonly UnoCallWindow[] {
  return state.unoWindow ? [state.unoWindow, ...(state.pendingUnoWindows ?? [])] : []
}

function setCallWindows(state: UnoGameState, windows: UnoCallWindow[]): void {
  state.unoWindow = windows[0] ?? null
  state.pendingUnoWindows = windows.slice(1)
}

function clearCall(state: UnoGameState, socketId: string): void {
  setCallWindows(state, unoCallWindows(state).filter((window) => window.socketId !== socketId))
  state.unoCalledSocketIds = state.unoCalledSocketIds.filter((id) => id !== socketId)
}

/** Every draw, including a forced one, ends a one-card hand's call status. */
function drawIntoHand(state: UnoGameState, socketId: string, count: number, rng: Rng = cryptoRng): UnoCard[] {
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
  if (drawn.length) {
    state.hands[socketId].push(...drawn)
    clearCall(state, socketId)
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
  setCallWindows(state, [])
  state.drawnCardId = null
}

function expireUnoWindows(state: UnoGameState, now: number, rng?: Rng): void {
  for (const { socketId, expiresAt } of unoCallWindows(state)) {
    if (state.hands[socketId]?.length !== 1) {
      clearCall(state, socketId)
    } else if (now >= expiresAt) {
      if (drawIntoHand(state, socketId, 2, rng).length) {
        state.lastAction = { socketId, type: 'unoPenalty', at: now }
      } else {
        clearCall(state, socketId)
      }
    }
  }
}

export type UnoStartOptions = {
  startsAt?: number
  turnSeconds?: number
  /** Deterministic RNG for tests/simulations. */
  rng?: Rng
}

export function startUno(players: UnoPlayerRef[], options: UnoStartOptions = {}): UnoGameState {
  if (players.length < 2 || players.length > 6) throw new Error('UNO cần từ 2 đến 6 người chơi.')
  if (new Set(players.map((player) => player.socketId)).size !== players.length)
    throw new Error('Mỗi người chơi chỉ được giữ một ghế.')
  const rng = options.rng ?? cryptoRng
  let deck = shuffleCards(createUnoDeck(), rng)
  const hands: Record<string, UnoCard[]> = {}
  for (const player of players) hands[player.socketId] = []
  for (let round = 0; round < UNO_CARDS_PER_PLAYER; round++)
    for (const player of players) {
      const card = deck.pop()
      if (card) hands[player.socketId].push(card)
    }
  // At most 42 cards were dealt from a deck with 76 numbers. Scan once so
  // even a deterministic shuffle cannot keep flipping the same action card.
  let starterIndex = deck.length - 1
  while (deck[starterIndex].type !== 'NUMBER') starterIndex--
  const [starter] = deck.splice(starterIndex, 1)
  if (starterIndex !== deck.length) deck = shuffleCards(deck, rng)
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
  if (!state.order.includes(actor) || inactive.has(actor)) return fail('Bạn không có ghế đang hoạt động trong ván này.')
  const activeCount = activeOrder(state, inactive).length
  if (activeCount < 2) return fail('Đang chờ người chơi kết nối lại.')
  if (action.type !== 'callUno' && now >= state.turnDeadlineAt) return fail('Đã hết thời gian lượt chơi.')
  expireUnoWindows(state, now, options.rng)
  const hand = state.hands[actor]

  if (action.type === 'callUno') {
    if (!unoCallWindows(state).some((window) => window.socketId === actor))
      return fail('Chưa đến lúc hô MỘT! hoặc bạn đã hô rồi.')
    clearCall(state, actor)
    state.unoCalledSocketIds.push(actor)
    state.lastAction = { socketId: actor, type: 'callUno', at: now }
    return { ok: true, state }
  }

  const currentSocketId = state.order[state.currentIndex]
  if (actor !== currentSocketId) return fail('Chưa đến lượt của bạn.')

  if (action.type === 'draw') {
    if (state.drawnCardId) return fail('Bạn đã rút bài trong lượt này.')
    const [drawn] = drawIntoHand(state, actor, 1, options.rng)
    if (!drawn) {
      // With only the discard top left there is no drawn card to pass on.
      if (hand.some((card) => canPlayUno(card, topCard(state), state.currentColor)))
        return fail('Hết bài để rút. Hãy đánh một lá hợp lệ.')
      state.lastAction = { socketId: actor, type: 'pass', at: now }
      setNextTurn(state, now, inactive)
      return { ok: true, state }
    }
    state.drawnCardId = drawn.id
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
  if (wild && (!action.chosenColor || !COLORS.includes(action.chosenColor))) return fail('Hãy chọn màu khi đánh lá đặc biệt.')
  if (!wild && action.chosenColor !== undefined) return fail('Chỉ lá đặc biệt mới chọn màu được.')
  const top = topCard(state)
  if (!canPlayUno(card, top, state.currentColor)) return fail('Lá bài này không khớp với lá trên cùng.')

  hand.splice(cardIndex, 1)
  state.discardPile.push(card)
  state.turnCount++
  clearCall(state, actor)
  state.lastAction = {
    socketId: actor,
    type: 'play',
    cardId: card.id,
    ...(wild && action.chosenColor ? { chosenColor: action.chosenColor } : {}),
    at: now
  }

  let steps = 1
  if (card.type === 'SKIP') {
    steps = 2
  } else if (card.type === 'REVERSE') {
    if (activeCount === 2) steps = 2
    else state.direction = (state.direction * -1) as 1 | -1
  } else if (card.type === 'DRAW_TWO' || card.type === 'WILD_DRAW_FOUR') {
    const victimIndex = advanceIndex(state, 1, inactive)
    const victimId = state.order[victimIndex]
    drawIntoHand(state, victimId, card.type === 'DRAW_TWO' ? 2 : 4, options.rng)
    steps = 2
  }
  state.currentColor = wild ? (action.chosenColor as UnoColor) : (card.color as UnoColor)

  if (hand.length === 0) {
    finishGame(state, actor)
    return { ok: true, state }
  }
  if (hand.length === 1) {
    setCallWindows(state, [...unoCallWindows(state), { socketId: actor, expiresAt: now + UNO_CALL_WINDOW_MS }])
  }
  setNextTurn(state, now, inactive, steps)
  return { ok: true, state }
}

/**
 * The room owns reconnect grace and forfeit settlement. Skip inactive seats
 * immediately, preserving the full first turn even during the countdown.
 */
export function tickUno(
  inputState: UnoGameState,
  options: { now?: number; inactive?: ReadonlySet<string>; rng?: Rng } = {}
): UnoGameState {
  const now = options.now ?? Date.now()
  const state = cloneState(inputState)
  const inactive = new Set<string>([...(options.inactive ?? []), ...state.departedSocketIds])
  if (state.status === 'FINISHED' || activeOrder(state, inactive).length < 2) return state
  expireUnoWindows(state, now, options.rng)
  const currentId = state.order[state.currentIndex]
  if (inactive.has(currentId)) {
    setNextTurn(state, Math.max(now, state.startsAt), inactive)
    return state
  }
  if (now >= state.startsAt && now >= state.turnDeadlineAt) {
    if (!state.drawnCardId) drawIntoHand(state, currentId, 1, options.rng)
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
  const isPlayer = state.order.includes(viewerSocketId) && !state.departedSocketIds.includes(viewerSocketId)
  const window = unoCallWindows(state).find((entry) => entry.socketId === viewerSocketId) ?? state.unoWindow
  return {
    status: state.status,
    startsAt: state.startsAt,
    turnSeconds: state.turnSeconds,
    turnDeadlineAt: state.turnDeadlineAt,
    hand: isPlayer ? structuredClone(state.hands[viewerSocketId]) : [],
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
    drawnCardId: isPlayer && viewerSocketId === currentSocketId ? state.drawnCardId : null,
    unoWindow: window ? { ...window } : null,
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
