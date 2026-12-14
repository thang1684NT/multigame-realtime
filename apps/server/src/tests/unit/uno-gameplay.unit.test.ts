import type { UnoAction, UnoCard, UnoColor } from '@multigame/contracts/uno'
import { describe, expect, it } from 'vitest'
import { unoBotAction } from '../../game-engines/uno/uno.bot.js'
import {
  finishUnoGame, startUno, tickUno, unoCallWindows, unoCurrentSocketId, unoOnAction, unoPublicState,
  type UnoGameState
} from '../../game-engines/uno/uno.engine.js'

const number = (id: string, value: number, color: UnoColor = 'RED'): UnoCard => ({ id, type: 'NUMBER', color, value })
const players = ['a', 'b', 'c', 'd'].map((socketId) => ({ socketId, nickname: socketId }))

function table(): UnoGameState {
  const state = startUno(players, { startsAt: 0, rng: () => 0 })
  state.currentColor = 'RED'
  state.discardPile = [number('top', 0)]
  state.hands = {
    a: [number('a1', 1), number('a2', 2)],
    b: [number('b1', 3), number('b2', 4)],
    c: [number('c1', 5), number('c2', 6)],
    d: [number('d1', 7), number('d2', 8)]
  }
  return state
}

function act(state: UnoGameState, actor: string, action: UnoAction, now: number): UnoGameState {
  const result = unoOnAction(state, actor, action, { now })
  if (!result.ok) throw new Error(result.error)
  return result.state
}

function overlappingCalls() {
  const first = act(table(), 'a', { type: 'play', cardId: 'a1' }, 1000)
  return act(first, 'b', { type: 'play', cardId: 'b1' }, 2000)
}

describe('MỘT! turn boundaries', () => {
  it('skips departed and disconnected seats during countdown without shortening the opening turn', () => {
    const state = table()
    state.startsAt = 3000
    state.departedSocketIds.push('a')
    const inactive = new Set(['b'])
    const next = tickUno(state, { now: 500, inactive })
    expect(unoCurrentSocketId(next)).toBe('c')
    expect(next.turnDeadlineAt).toBe(33000)
    expect(next.hands).toEqual(state.hands)
    expect(unoOnAction(next, 'c', { type: 'draw' }, { now: 2999, inactive }).ok).toBe(false)
    expect(unoOnAction(next, 'c', { type: 'draw' }, { now: 3000, inactive }).ok).toBe(true)
  })

  it('skips immediately in reverse, clearing the private draw without drawing again on timeout', () => {
    const state = act(table(), 'a', { type: 'draw' }, 1000)
    state.direction = -1
    state.departedSocketIds.push('d')
    const inactive = new Set(['a'])
    expect(unoOnAction(state, 'a', { type: 'pass' }, { now: 1100, inactive }).ok).toBe(false)
    for (const now of [1100, 30000]) {
      const next = tickUno(state, { now, inactive })
      expect(unoCurrentSocketId(next)).toBe('c')
      expect(next.drawnCardId).toBeNull()
      expect(next.hands).toEqual(state.hands)
      expect(next.turnDeadlineAt).toBe(now + 30000)
    }
  })

  it('leaves forfeit settlement to the room during reconnect grace', () => {
    const state = table()
    state.departedSocketIds.push('b', 'c')
    const options = { now: 30000, inactive: new Set(['d']) }
    expect(tickUno(state, options)).toEqual(state)
    expect(unoOnAction(state, 'a', { type: 'draw' }, { ...options, now: 100 }).ok).toBe(false)
    expect(finishUnoGame(state, 'a').placements?.map((p) => p.socketId)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('rejects late play, draw and pass before tick, and never charges a second draw', () => {
    const state = table()
    state.hands.a = [number('last', 1)]
    const atDeadline = { now: state.turnDeadlineAt }
    expect(unoOnAction(state, 'a', { type: 'play', cardId: 'last' }, atDeadline).ok).toBe(false)
    expect(unoOnAction(state, 'a', { type: 'draw' }, atDeadline).ok).toBe(false)
    expect(unoBotAction(state, 'a', 'hard', atDeadline.now)).toBeUndefined()
    const drawn = act(state, 'a', { type: 'draw' }, atDeadline.now - 1)
    expect(drawn.turnDeadlineAt).toBe(atDeadline.now)
    expect(unoOnAction(drawn, 'a', { type: 'pass' }, atDeadline).ok).toBe(false)
    const next = tickUno(drawn, atDeadline)
    expect(next.hands.a).toHaveLength(2)
    expect(next.drawnCardId).toBeNull()
    expect(unoCurrentSocketId(next)).toBe('b')
    expect(tickUno(next, atDeadline)).toEqual(next)
  })
})

describe('MỘT! overlapping five-second calls', () => {
  it('keeps the earliest deadline for tick and shows each caller their own clock', () => {
    const state = overlappingCalls()
    expect(state.unoWindow).toEqual({ socketId: 'a', expiresAt: 6000 })
    expect(unoPublicState(state, 'a').unoWindow).toEqual(state.unoWindow)
    expect(unoPublicState(state, 'b').unoWindow).toEqual({ socketId: 'b', expiresAt: 7000 })
    expect(unoPublicState(state, 'viewer')).not.toHaveProperty('pendingUnoWindows')
    expect(unoBotAction(state, 'b', 'hard', 2500)).toEqual({ type: 'callUno' })
    const called = act(state, 'b', { type: 'callUno' }, 2500)
    expect(unoCallWindows(called)).toEqual([state.unoWindow])
    expect(called.turnDeadlineAt).toBe(state.turnDeadlineAt)
    expect(unoOnAction(called, 'b', { type: 'callUno' }, { now: 3000 }).ok).toBe(false)
    const ticked = tickUno(called, { now: 6000 })
    expect(ticked.hands.a).toHaveLength(3)
    expect(ticked.hands.b).toHaveLength(1)
    expect(ticked.unoCalledSocketIds).toEqual(['b'])
  })

  it('expires calls independently, even when a single late tick covers both', () => {
    const state = overlappingCalls()
    expect(unoOnAction(state, 'a', { type: 'callUno' }, { now: 6000 }).ok).toBe(false)
    expect(unoBotAction(state, 'a', 'hard', 6000)).toBeUndefined()
    const first = tickUno(state, { now: 6000 })
    expect(first.unoWindow).toEqual({ socketId: 'b', expiresAt: 7000 })
    expect(first.hands.a).toHaveLength(3)
    expect(first.hands.b).toHaveLength(1)
    const both = tickUno(state, { now: 7000 })
    expect(both).toEqual(tickUno(first, { now: 7000 }))
    expect(both.hands.b).toHaveLength(3)
    expect(unoCallWindows(both)).toEqual([])
    expect(tickUno(both, { now: 8000 })).toEqual(both)
  })

  it('applies overdue penalties before the next accepted action, using the supplied reshuffle', () => {
    const state = overlappingCalls()
    state.drawPile = []
    const result = unoOnAction(state, 'b', { type: 'callUno' }, { now: 6999, rng: () => 0 })
    if (!result.ok) throw new Error(result.error)
    expect(result.state.hands.a.map((card) => card.id)).toEqual(['a2', 'top', 'a1'])
    expect(result.state.discardPile.map((card) => card.id)).toEqual(['b1'])
    expect(result.state.unoCalledSocketIds).toEqual(['b'])
    expect(state.hands.a).toHaveLength(1)
  })

  it('clears stale calls on +2 and scores a winning penalty against the next active seat', () => {
    const state = overlappingCalls()
    state.departedSocketIds.push('d')
    state.hands.c = [{ id: 'plus', type: 'DRAW_TWO', color: 'RED', value: null }, number('c2', 6), number('c3', 7)]
    state.drawPile = [number('p1', 8), number('p2', 9)]
    const next = act(state, 'c', { type: 'play', cardId: 'plus' }, 3000)
    expect(unoCurrentSocketId(next)).toBe('b')
    expect(unoCallWindows(next)).toEqual([{ socketId: 'b', expiresAt: 7000 }])
    expect(tickUno(next, { now: 6000 }).hands.a).toHaveLength(3)
    const called = act(state, 'a', { type: 'callUno' }, 2500)
    called.hands.c = [called.hands.c[0]]
    const win = act(called, 'c', { type: 'play', cardId: 'plus' }, 3000)
    expect(win.winnerSocketId).toBe('c')
    expect(win.awardPoints).toBe(2 + 8 + 9 + 4 + 7 + 8)
    expect(win.unoCalledSocketIds).toEqual([])
    expect(unoCallWindows(win)).toEqual([])
  })
})

describe('MỘT! deck exhaustion and bots', () => {
  it('keeps all 108 unique cards when a deterministic deal leaves an action on top', () => {
    const seats = [...players, { socketId: 'e', nickname: 'e' }]
    const state = startUno(seats, { startsAt: 0, rng: (max) => max - 1 })
    const cards = [...Object.values(state.hands).flat(), ...state.discardPile, ...state.drawPile]
    expect(state.discardPile[0].type).toBe('NUMBER')
    expect(cards).toHaveLength(108)
    expect(new Set(cards.map((card) => card.id)).size).toBe(108)
    expect(() => startUno([players[0], players[0]])).toThrow()
  })

  it('lets a bot play only a newly drawn match or pass, keeping the drawn id private', () => {
    const state = table()
    state.drawPile = [number('draw', 0, 'GREEN')]
    const drawn = act(state, 'a', { type: 'draw' }, 500)
    expect(unoPublicState(drawn, 'a').drawnCardId).toBe('draw')
    expect(unoPublicState(drawn, 'b').drawnCardId).toBeNull()
    expect(unoPublicState(drawn, 'viewer').drawnCardId).toBeNull()
    expect(unoOnAction(drawn, 'a', { type: 'draw' }, { now: 600 }).ok).toBe(false)
    expect(unoBotAction(drawn, 'a', 'hard')).toEqual({ type: 'play', cardId: 'draw' })
    state.drawPile = [number('other', 9, 'GREEN')]
    const blocked = act(state, 'a', { type: 'draw' }, 500)
    expect(unoBotAction(blocked, 'a', 'medium')).toEqual({ type: 'pass' })
    blocked.departedSocketIds.push('a')
    expect(unoPublicState(blocked, 'a')).toMatchObject({ hand: [], drawnCardId: null })
    expect(unoBotAction(blocked, 'a', 'hard')).toBeUndefined()
  })

  it('passes a blocked bot immediately when only the discard top remains', () => {
    const state = table()
    state.hands.a = [number('a', 2, 'BLUE')]
    state.drawPile = []
    const move = unoBotAction(state, 'a', 'hard', 500)
    if (!move) throw new Error('Bot must act')
    const next = act(state, 'a', move, 500)
    expect(unoCurrentSocketId(next)).toBe('b')
    expect(next.lastAction?.type).toBe('pass')
    expect(next.discardPile).toEqual(state.discardPile)
    expect(next.hands).toEqual(state.hands)
    expect(unoOnAction(next, 'b', { type: 'draw' }, { now: 600 }).ok).toBe(false)
  })

  it('recycles mid-penalty, keeps the new wild on top and draws only available cards', () => {
    const state = table()
    state.hands.a = [{ id: 'wild', type: 'WILD_DRAW_FOUR', color: 'WILD', value: null }, number('left', 3)]
    state.drawPile = [number('draw', 4)]
    const next = act(state, 'a', { type: 'play', cardId: 'wild', chosenColor: 'GREEN' }, 1000)
    expect(next.hands.b.map((card) => card.id)).toEqual(['b1', 'b2', 'draw', 'top'])
    expect(next.discardPile).toEqual([state.hands.a[0]])
    expect(unoCurrentSocketId(next)).toBe('c')
    expect(next.currentColor).toBe('GREEN')
  })

  it('keeps easy call decisions stable across scheduler retries without looking at opponents', () => {
    const state = overlappingCalls()
    const decisions = new Set<string | undefined>()
    for (let i = 0; i < 50; i++) {
      state.unoWindow!.expiresAt = 6000 + i
      const choice = unoBotAction(state, 'a', 'easy', 3000)
      decisions.add(choice?.type)
      const snapshot = structuredClone(state)
      snapshot.hands.b = []
      expect(unoBotAction(snapshot, 'a', 'easy', 4000)).toEqual(choice)
    }
    expect(decisions).toEqual(new Set(['callUno', undefined]))
  })
})
