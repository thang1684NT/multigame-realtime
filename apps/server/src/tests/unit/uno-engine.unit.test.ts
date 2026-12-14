import { describe, expect, it } from 'vitest'
import { UNO_RANKS, unoRank } from '@multigame/contracts/uno'
import {
  canPlayUno,
  createUnoDeck,
  startUno,
  tickUno,
  unoHandPoints,
  unoOnAction,
  unoPublicState
} from '../../game-engines/uno/uno.engine.js'
import type { UnoGameState } from '../../game-engines/uno/uno.engine.js'
import { unoBotAction, unoBotChooseColor, unoBotThinkDelayMs } from '../../game-engines/uno/uno.bot.js'
import { LobbyStore, serializeRoomForSocket } from '../../modules/rooms/services/room.service.js'
import type { UnoCard } from '@multigame/contracts/uno'

function seededRng(seed: number) {
  let value = seed >>> 0
  return (max: number) => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value % max
  }
}

function card(id: string, color: UnoCard['color'], type: UnoCard['type'], value: number | null = null): UnoCard {
  return { id, color, type, value }
}

function freshState(players = ['a', 'b', 'c'], seed = 42): UnoGameState {
  const state = startUno(
    players.map((socketId) => ({ socketId, nickname: socketId.toUpperCase() })),
    { startsAt: 0, turnSeconds: 30, rng: seededRng(seed) }
  )
  return state
}

/** Replace hands/turn context deterministically for rule scenarios. */
function scenario(overrides: {
  hands: Record<string, UnoCard[]>
  top: UnoCard
  currentColor?: UnoCard['color']
  currentIndex?: number
  drawPile?: UnoCard[]
}): UnoGameState {
  const state = freshState(Object.keys(overrides.hands))
  state.hands = overrides.hands
  state.discardPile = [overrides.top]
  state.currentColor = (overrides.currentColor ?? (overrides.top.color === 'WILD' ? 'RED' : overrides.top.color)) as UnoGameState['currentColor']
  state.currentIndex = overrides.currentIndex ?? 0
  state.direction = 1
  state.drawnCardId = null
  state.unoWindow = null
  state.unoCalledSocketIds = []
  state.drawPile = overrides.drawPile ?? [
    card('p1', 'RED', 'NUMBER', 1), card('p2', 'BLUE', 'NUMBER', 2), card('p3', 'GREEN', 'NUMBER', 3),
    card('p4', 'YELLOW', 'NUMBER', 4), card('p5', 'RED', 'NUMBER', 5), card('p6', 'BLUE', 'NUMBER', 6)
  ]
  state.turnDeadlineAt = 1_000_000
  return state
}

const NOW = { now: 1000 }

describe('UNO deck and setup', () => {
  it('builds the standard 108-card deck', () => {
    const deck = createUnoDeck()
    expect(deck).toHaveLength(108)
    expect(new Set(deck.map((entry) => entry.id)).size).toBe(108)
    for (const color of ['RED', 'YELLOW', 'GREEN', 'BLUE'] as const) {
      const mine = deck.filter((entry) => entry.color === color)
      expect(mine).toHaveLength(25)
      expect(mine.filter((entry) => entry.type === 'NUMBER' && entry.value === 0)).toHaveLength(1)
      for (let n = 1; n <= 9; n++) expect(mine.filter((entry) => entry.type === 'NUMBER' && entry.value === n)).toHaveLength(2)
      for (const type of ['SKIP', 'REVERSE', 'DRAW_TWO'] as const) expect(mine.filter((entry) => entry.type === type)).toHaveLength(2)
    }
    expect(deck.filter((entry) => entry.type === 'WILD')).toHaveLength(4)
    expect(deck.filter((entry) => entry.type === 'WILD_DRAW_FOUR')).toHaveLength(4)
  })

  it('deals 7 cards to each player and flips a number starter', () => {
    for (const count of [2, 3, 4, 6]) {
      const players = Array.from({ length: count }, (_, i) => `p${i}`)
      const state = freshState(players, 7 + count)
      for (const socketId of players) expect(state.hands[socketId]).toHaveLength(7)
      expect(state.discardPile).toHaveLength(1)
      expect(state.discardPile[0].type).toBe('NUMBER')
      expect(state.drawPile).toHaveLength(108 - count * 7 - 1)
      expect(state.currentColor).toBe(state.discardPile[0].color)
    }
  })

  it('chooses the first player randomly via the injected rng', () => {
    const players = ['a', 'b', 'c'].map((socketId) => ({ socketId, nickname: socketId.toUpperCase() }))
    const lastStarts = startUno(players, { startsAt: 0, rng: (max) => max - 1 })
    expect(lastStarts.order[lastStarts.currentIndex]).toBe('c')
    const firstStarts = startUno(players, { startsAt: 0, rng: () => 0 })
    expect(firstStarts.order[firstStarts.currentIndex]).toBe('a')
  })

  it('matches by color, number, or action type and always allows wilds', () => {
    const top = card('t', 'RED', 'NUMBER', 5)
    expect(canPlayUno(card('a', 'RED', 'NUMBER', 2), top, 'RED')).toBe(true)
    expect(canPlayUno(card('a', 'BLUE', 'NUMBER', 5), top, 'RED')).toBe(true)
    expect(canPlayUno(card('a', 'BLUE', 'NUMBER', 2), top, 'RED')).toBe(false)
    expect(canPlayUno(card('a', 'BLUE', 'SKIP'), card('t', 'GREEN', 'SKIP'), 'GREEN')).toBe(true)
    expect(canPlayUno(card('a', 'WILD', 'WILD'), top, 'RED')).toBe(true)
    expect(canPlayUno(card('a', 'BLUE', 'NUMBER', 2), card('t', 'WILD', 'WILD_DRAW_FOUR'), 'GREEN')).toBe(false)
    expect(canPlayUno(card('a', 'GREEN', 'NUMBER', 2), card('t', 'WILD', 'WILD_DRAW_FOUR'), 'GREEN')).toBe(true)
  })
})

describe('UNO turns and effects', () => {
  it('rejects out-of-turn and non-matching plays', () => {
    const state = scenario({
      hands: { a: [card('a1', 'BLUE', 'NUMBER', 2), card('a2', 'RED', 'NUMBER', 3)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    expect(unoOnAction(state, 'b', { type: 'play', cardId: 'b1' }, NOW)).toMatchObject({ ok: false })
    expect(unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)).toMatchObject({ ok: false })
    const played = unoOnAction(state, 'a', { type: 'play', cardId: 'a2' }, NOW)
    expect(played.ok).toBe(true)
    if (played.ok) expect(played.state.order[played.state.currentIndex]).toBe('b')
  })

  it('skip passes over the next player', () => {
    const state = scenario({
      hands: { a: [card('a1', 'RED', 'SKIP'), card('a2', 'RED', 'NUMBER', 3)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const result = unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.order[result.state.currentIndex]).toBe('c')
  })

  it('reverse flips direction with 3+ players and acts as skip with 2 players', () => {
    const three = scenario({
      hands: { a: [card('a1', 'RED', 'REVERSE'), card('a2', 'RED', 'NUMBER', 3)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const reversed = unoOnAction(three, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(reversed.ok).toBe(true)
    if (reversed.ok) {
      expect(reversed.state.direction).toBe(-1)
      expect(reversed.state.order[reversed.state.currentIndex]).toBe('c')
    }
    const two = scenario({
      hands: { a: [card('a1', 'RED', 'REVERSE'), card('a2', 'RED', 'NUMBER', 3)], b: [card('b1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const replayed = unoOnAction(two, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(replayed.ok).toBe(true)
    if (replayed.ok) expect(replayed.state.order[replayed.state.currentIndex]).toBe('a')
  })

  it('draw two makes the next player draw two and lose the turn (no stacking)', () => {
    const state = scenario({
      hands: {
        a: [card('a1', 'RED', 'DRAW_TWO'), card('a2', 'RED', 'NUMBER', 3)],
        b: [card('b1', 'RED', 'NUMBER', 1)],
        c: [card('c1', 'RED', 'NUMBER', 1)]
      },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const result = unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.hands.b).toHaveLength(3)
      expect(result.state.order[result.state.currentIndex]).toBe('c')
    }
  })

  it('wild requires a color, wild draw four deals four and sets the color', () => {
    const state = scenario({
      hands: {
        a: [card('a1', 'WILD', 'WILD_DRAW_FOUR'), card('a2', 'RED', 'NUMBER', 3)],
        b: [card('b1', 'RED', 'NUMBER', 1)],
        c: [card('c1', 'RED', 'NUMBER', 1)]
      },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    expect(unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)).toMatchObject({ ok: false })
    const result = unoOnAction(state, 'a', { type: 'play', cardId: 'a1', chosenColor: 'BLUE' }, NOW)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.hands.b).toHaveLength(5)
      expect(result.state.currentColor).toBe('BLUE')
      expect(result.state.order[result.state.currentIndex]).toBe('c')
    }
  })
})

describe('UNO draw, pass and reshuffle', () => {
  it('only the drawn card may be played after drawing; pass requires a draw first', () => {
    const state = scenario({
      hands: { a: [card('a1', 'RED', 'NUMBER', 9), card('a2', 'RED', 'NUMBER', 8)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5),
      drawPile: [card('drawn', 'BLUE', 'NUMBER', 5)]
    })
    expect(unoOnAction(state, 'a', { type: 'pass' }, NOW)).toMatchObject({ ok: false })
    const drawnResult = unoOnAction(state, 'a', { type: 'draw' }, NOW)
    expect(drawnResult.ok).toBe(true)
    if (!drawnResult.ok) return
    expect(drawnResult.state.drawnCardId).toBe('drawn')
    expect(unoOnAction(drawnResult.state, 'a', { type: 'play', cardId: 'a1' }, NOW)).toMatchObject({ ok: false })
    const played = unoOnAction(drawnResult.state, 'a', { type: 'play', cardId: 'drawn' }, NOW)
    expect(played.ok).toBe(true)
  })

  it('reshuffles the discard pile when the draw pile runs out, keeping the top card', () => {
    const state = scenario({
      hands: { a: [card('a1', 'BLUE', 'NUMBER', 2)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('top', 'RED', 'NUMBER', 7),
      drawPile: []
    })
    state.discardPile = [card('d1', 'GREEN', 'NUMBER', 1), card('d2', 'YELLOW', 'NUMBER', 2), card('top', 'RED', 'NUMBER', 7)]
    const result = unoOnAction(state, 'a', { type: 'draw' }, { ...NOW, rng: seededRng(3) })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.discardPile).toEqual([card('top', 'RED', 'NUMBER', 7)])
      expect(result.state.hands.a).toHaveLength(2)
      expect(result.state.drawPile).toHaveLength(1)
    }
  })
})

describe('UNO call window, scoring and hidden information', () => {
  it('opens a call window at one card, accepts a timely call, and penalizes expiry', () => {
    const state = scenario({
      hands: { a: [card('a1', 'RED', 'NUMBER', 3), card('a2', 'RED', 'NUMBER', 4)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const played = unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(played.ok).toBe(true)
    if (!played.ok) return
    expect(played.state.unoWindow?.socketId).toBe('a')
    const called = unoOnAction(played.state, 'a', { type: 'callUno' }, { now: 1500 })
    expect(called.ok).toBe(true)
    if (called.ok) expect(called.state.unoCalledSocketIds).toContain('a')

    const expired = tickUno(played.state, { now: 1000 + 5000 })
    expect(expired.hands.a).toHaveLength(3)
    expect(expired.unoWindow).toBeNull()
    expect(expired.lastAction?.type).toBe('unoPenalty')
  })

  it('finishes with placements and award points from remaining hands', () => {
    const state = scenario({
      hands: {
        a: [card('a1', 'RED', 'NUMBER', 3)],
        b: [card('b1', 'BLUE', 'SKIP'), card('b2', 'RED', 'NUMBER', 9)],
        c: [card('c1', 'WILD', 'WILD'), card('c2', 'GREEN', 'NUMBER', 5), card('c3', 'GREEN', 'NUMBER', 5)]
      },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    expect(unoHandPoints(state.hands.b)).toBe(29)
    expect(unoHandPoints(state.hands.c)).toBe(60)
    const result = unoOnAction(state, 'a', { type: 'play', cardId: 'a1' }, NOW)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.state.status).toBe('FINISHED')
    expect(result.state.winnerSocketId).toBe('a')
    expect(result.state.placements).toEqual([
      { socketId: 'a', place: 1, handPoints: 0 },
      { socketId: 'b', place: 2, handPoints: 29 },
      { socketId: 'c', place: 3, handPoints: 60 }
    ])
    expect(result.state.awardPoints).toBe(89)
  })

  it('never leaks opponent hands or the draw order in a public view', () => {
    const state = scenario({
      hands: {
        a: [card('secret-a', 'BLUE', 'NUMBER', 9)],
        b: [card('b1', 'RED', 'NUMBER', 1), card('b2', 'RED', 'NUMBER', 2)],
        c: [card('c1', 'RED', 'NUMBER', 1)]
      },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    const viewForB = unoPublicState(state, 'b')
    const serialized = JSON.stringify(viewForB)
    expect(serialized).not.toContain('secret-a')
    expect(viewForB.hand.map((entry) => entry.id)).toEqual(['b1', 'b2'])
    expect(viewForB.seats.find((seat) => seat.socketId === 'a')?.cardCount).toBe(1)
    expect(viewForB.drawPileCount).toBe(state.drawPile.length)
    expect(viewForB.drawnCardId).toBeNull()
  })

  it('timeout draws and passes the turn through tickUno', () => {
    const state = scenario({
      hands: { a: [card('a1', 'BLUE', 'NUMBER', 2)], b: [card('b1', 'RED', 'NUMBER', 1)], c: [card('c1', 'RED', 'NUMBER', 1)] },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    state.turnDeadlineAt = 500
    const ticked = tickUno(state, { now: 1000 })
    expect(ticked.hands.a).toHaveLength(2)
    expect(ticked.order[ticked.currentIndex]).toBe('b')
    expect(ticked.lastAction?.type).toBe('timeout')
  })
})

describe('UNO bot (BasicStrategy port)', () => {
  it('hard prioritizes action cards, then numbers, then wilds; color follows the majority', () => {
    const state = scenario({
      hands: {
        a: [
          card('wild', 'WILD', 'WILD'), card('num', 'RED', 'NUMBER', 3),
          card('skip', 'RED', 'SKIP'), card('w1', 'BLUE', 'NUMBER', 1), card('w2', 'BLUE', 'NUMBER', 2), card('w3', 'BLUE', 'NUMBER', 4)
        ],
        b: [card('b1', 'RED', 'NUMBER', 1)],
        c: [card('c1', 'RED', 'NUMBER', 1)]
      },
      top: card('t', 'RED', 'NUMBER', 5)
    })
    expect(unoBotAction(state, 'a', 'hard')).toEqual({ type: 'play', cardId: 'skip' })
    const noAction = structuredClone(state)
    noAction.hands.a = noAction.hands.a.filter((entry) => entry.id !== 'skip')
    expect(unoBotAction(noAction, 'a', 'hard')).toEqual({ type: 'play', cardId: 'num' })
    expect(unoBotChooseColor(state.hands.a.filter((entry) => entry.id !== 'wild'))).toBe('BLUE')
    expect(unoBotChooseColor([])).toBe('RED')
  })

  it('bot think delays are positive, difficulty-ordered and bounded', () => {
    const atMin = () => 0
    const atMax = (max: number) => max - 1
    // Floors: easy hesitates longest, hard answers quickest, UNO calls fastest.
    expect(unoBotThinkDelayMs('easy', false, atMin)).toBe(1300)
    expect(unoBotThinkDelayMs('medium', false, atMin)).toBe(900)
    expect(unoBotThinkDelayMs('hard', false, atMin)).toBe(650)
    expect(unoBotThinkDelayMs('easy', true, atMin)).toBe(350)
    // Ceilings stay well under the 30s turn clock.
    expect(unoBotThinkDelayMs('easy', false, atMax)).toBeLessThan(2400)
    expect(unoBotThinkDelayMs('hard', true, atMax)).toBeLessThan(1100)
    for (let i = 0; i < 50; i++) {
      const delay = unoBotThinkDelayMs('medium', false)
      expect(delay).toBeGreaterThanOrEqual(900)
      expect(delay).toBeLessThan(1700)
    }
  })

  it('bot-vs-bot simulations always finish with legal actions only', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const playerCount = 2 + (seed % 5)
      let state = freshState(Array.from({ length: playerCount }, (_, i) => `p${i}`), seed * 1000 + 7)
      let now = 1000
      let guard = 0
      while (state.status !== 'FINISHED' && guard++ < 10000) {
        const windowOwner = state.unoWindow?.socketId
        const actor = windowOwner && (state.hands[windowOwner]?.length ?? 0) === 1
          ? windowOwner
          : state.order[state.currentIndex]
        const action = windowOwner === actor
          ? { type: 'callUno' as const }
          : unoBotAction(state, actor, seed % 3 === 0 ? 'medium' : 'hard')
        expect(action, `seed ${seed} guard ${guard}`).toBeDefined()
        if (!action) break
        const result = unoOnAction(state, actor, action, { now })
        expect(result.ok, `seed ${seed} action ${JSON.stringify(action)}: ${!result.ok ? result.error : ''}`).toBe(true)
        if (!result.ok) break
        state = result.state
        now += 10
      }
      expect(state.status).toBe('FINISHED')
      expect(state.winnerSocketId).toBeTruthy()
      expect(state.placements?.[0].socketId).toBe(state.winnerSocketId)
    }
  })
})

describe('UNO ranks', () => {
  it('maps every boundary of the eight tiers', () => {
    expect(UNO_RANKS).toHaveLength(8)
    const cases: Array<[number, string]> = [
      [0, 'rookie'], [499, 'rookie'], [500, 'apprentice'], [799, 'apprentice'],
      [800, 'skilled'], [1099, 'skilled'], [1100, 'advanced'], [1399, 'advanced'],
      [1400, 'elite'], [1699, 'elite'], [1700, 'master'], [1999, 'master'],
      [2000, 'grandmaster'], [2299, 'grandmaster'], [2300, 'legendary'], [9999, 'legendary']
    ]
    for (const [rating, key] of cases) expect(unoRank(rating).key, `rating ${rating}`).toBe(key)
    expect(unoRank(800).label).toBe('Thiện Xạ')
    expect(unoRank(2300).label).toBe('Vô Song')
  })
})

describe('UNO room integration (LobbyStore)', () => {
  it('creates a 6-seat room, requires 2 players, starts, plays, and hides hands per viewer', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'host', nickname: 'Host', name: 'MOT!', game: 'UNO', visibility: 'PRIVATE' })
    expect(room.maxPlayers).toBe(6)
    expect(store.startGame({ socketId: 'host', code: room.code })).toMatchObject({ ok: false })
    store.joinRoom({ socketId: 'guest', nickname: 'Guest', code: room.code })
    store.addBot(room, 'hard')
    const bot = room.players.find((player) => player.isBot)!
    bot.ready = true
    const started = store.startGame({ socketId: 'host', code: room.code })
    expect(started.ok).toBe(true)
    if (!started.ok) return
    expect(started.game).toBe('UNO')
    expect(room.unoState?.hands.host).toHaveLength(7)

    const viewForGuest = serializeRoomForSocket(room, 'guest')
    const serialized = JSON.stringify(viewForGuest.unoState)
    const guestHandIds = new Set(viewForGuest.unoState?.hand.map((entry) => entry.id))
    for (const hidden of Object.values(room.unoState!.hands.host)) {
      expect(guestHandIds.has(hidden.id)).toBe(false)
      expect(serialized).not.toContain(`"id":"${hidden.id}"`)
    }
    expect(viewForGuest.unoState?.hand).toHaveLength(7)

    // Current player draws legally through the store (skip the 3s countdown).
    room.unoState!.startsAt = 0
    const current = room.unoState!.order[room.unoState!.currentIndex]
    const played = store.applyUnoAction({ socketId: current, code: room.code, action: { type: 'draw' } })
    expect(played.ok).toBe(true)
  })

  it('ranked UNO requires exactly four players', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'host', nickname: 'Host', name: 'MOT! Ranked', game: 'UNO', visibility: 'PRIVATE',
      settings: { mode: 'RANKED' }
    })
    room.players[0].registered = true
    store.joinRoom({ socketId: 'b', nickname: 'B', code: room.code })
    store.joinRoom({ socketId: 'c', nickname: 'C', code: room.code })
    for (const player of room.players) player.ready = true
    const result = store.startGame({ socketId: 'host', code: room.code })
    expect(result.ok).toBe(false)
  })
})
