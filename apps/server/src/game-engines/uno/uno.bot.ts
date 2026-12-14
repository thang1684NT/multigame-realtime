/**
 * UNO bot provider adapted from `BasicStrategy`
 * (https://github.com/imjasonh/uno, commit 0111223d109ea80f829b92b6f10126552f01f86b),
 * licensed under the Apache License, Version 2.0.
 *
 * Original strategy: prefer action cards, then number cards, save wild cards for
 * last; when playing a wild, declare the most common color in the remaining hand.
 * Adaptations for this server: TypeScript port against UnoGameState, the
 * pending-draw stacking rules removed (MỘT! does not stack +2/+4), drawn-card
 * replay allowed, and easy/medium difficulty variants layered on the same core.
 * The engine re-validates every returned action before applying it.
 */
import { randomInt } from 'node:crypto'
import type { UnoAction, UnoCard, UnoColor } from '@multigame/contracts/uno'
import { canPlayUno, isWildCard, unoCurrentSocketId } from './uno.engine.js'
import type { UnoGameState } from './uno.types.js'

const COLORS: UnoColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE']

/**
 * Human-like think time before a bot acts, so consecutive bot plays stay
 * watchable instead of landing back-to-back. Easier bots hesitate longer;
 * an UNO window call is quicker (the bot must shout within its 5s window).
 */
export function unoBotThinkDelayMs(difficulty: string, isUnoCall: boolean, random: (max: number) => number = randomInt): number {
  if (isUnoCall) return 350 + random(650)
  if (difficulty === 'easy') return 1300 + random(1000)
  if (difficulty === 'hard') return 650 + random(600)
  return 900 + random(800)
}

function topCard(state: UnoGameState): UnoCard | null {
  return state.discardPile[state.discardPile.length - 1] ?? null
}

/** Most common color in the hand (the BasicStrategy chooseColor rule); RED when empty. */
export function unoBotChooseColor(hand: UnoCard[]): UnoColor {
  const counts: Record<UnoColor, number> = { RED: 0, YELLOW: 0, GREEN: 0, BLUE: 0 }
  for (const card of hand)
    if (card.color !== 'WILD') counts[card.color]++
  let best: UnoColor = 'RED'
  let bestCount = 0
  for (const color of COLORS)
    if (counts[color] > bestCount) {
      bestCount = counts[color]
      best = color
    }
  return best
}

function playableCards(state: UnoGameState, hand: UnoCard[]): UnoCard[] {
  const top = topCard(state)
  return hand.filter((card) => {
    if (state.drawnCardId && card.id !== state.drawnCardId) return false
    return canPlayUno(card, top, state.currentColor)
  })
}

function playAction(state: UnoGameState, hand: UnoCard[], card: UnoCard): UnoAction {
  if (isWildCard(card)) {
    const remaining = hand.filter((entry) => entry.id !== card.id)
    return { type: 'play', cardId: card.id, chosenColor: unoBotChooseColor(remaining) }
  }
  return { type: 'play', cardId: card.id }
}

/**
 * Choose the bot's next action for the current seat, or undefined when the bot
 * has nothing to do (not its turn, game over, or an easy bot "forgot" to call).
 */
export function unoBotAction(state: UnoGameState, actor: string, difficulty: string): UnoAction | undefined {
  if (state.status === 'FINISHED') return undefined
  // A pending UNO call for this bot seat takes priority over playing.
  if (state.unoWindow?.socketId === actor) {
    if (difficulty === 'easy' && randomInt(10) < 3) return undefined
    if ((state.hands[actor] ?? []).length === 1) return { type: 'callUno' }
  }
  if (unoCurrentSocketId(state) !== actor) return undefined
  const hand = state.hands[actor] ?? []
  const playable = playableCards(state, hand)
  if (!playable.length) return state.drawnCardId ? { type: 'pass' } : { type: 'draw' }

  if (difficulty === 'easy') {
    const card = playable[randomInt(playable.length)]
    if (isWildCard(card)) {
      const colors = COLORS
      return { type: 'play', cardId: card.id, chosenColor: colors[randomInt(colors.length)] }
    }
    return { type: 'play', cardId: card.id }
  }

  const actions = playable.filter((card) => card.type === 'SKIP' || card.type === 'REVERSE' || card.type === 'DRAW_TWO')
  const numbers = playable.filter((card) => card.type === 'NUMBER')
  const wilds = playable.filter((card) => card.type === 'WILD')
  const wildDrawFours = playable.filter((card) => card.type === 'WILD_DRAW_FOUR')
  // Hard keeps the original BasicStrategy priority (actions first); medium skips it.
  const tiers = difficulty === 'hard' ? [actions, numbers, wilds, wildDrawFours] : [numbers, actions, wilds, wildDrawFours]
  for (const tier of tiers)
    if (tier.length) return playAction(state, hand, tier[0])
  return playAction(state, hand, playable[0])
}
