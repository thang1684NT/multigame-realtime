/**
 * Headless UNO (MỘT!) simulation, modelled on the CLI simulator idea from
 * imjasonh/uno: play many bot-vs-bot games through the authoritative engine
 * to smoke out deadlocks, illegal bot actions and non-terminating rounds.
 *
 * Usage: tsx scripts/simulate-uno.ts [--players 4] [--games 100] [--seed 42] [--verbose]
 */
import { randomInt } from 'node:crypto'
import { startUno, tickUno, unoOnAction } from '../src/game-engines/uno/uno.engine.js'
import { unoBotAction } from '../src/game-engines/uno/uno.bot.js'
import type { UnoGameState } from '../src/game-engines/uno/uno.engine.js'

function arg(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`)
  const value = index >= 0 ? Number(process.argv[index + 1]) : fallback
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

const playersCount = Math.min(6, Math.max(2, arg('players', 4)))
const games = Math.min(100000, arg('games', 100))
const baseSeed = arg('seed', 42)
const verbose = process.argv.includes('--verbose')

function seededRng(seed: number) {
  let value = seed >>> 0
  return (max: number) => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value % max
  }
}

function playOneGame(seed: number): { winner: string; turns: number } {
  const difficulties = ['easy', 'medium', 'hard']
  let state: UnoGameState = startUno(
    Array.from({ length: playersCount }, (_, index) => ({ socketId: `p${index}`, nickname: `Bot ${index + 1}` })),
    { startsAt: 0, turnSeconds: 30, rng: seededRng(seed) }
  )
  let now = 1000
  let guard = 0
  while (state.status !== 'FINISHED') {
    if (++guard > 20000) throw new Error(`Game seed ${seed} did not finish within 20000 actions`)
    const windowOwner = state.unoWindow?.socketId
    const actor = windowOwner && (state.hands[windowOwner]?.length ?? 0) === 1
      ? windowOwner
      : state.order[state.currentIndex]
    const difficulty = difficulties[Number(actor.slice(1)) % difficulties.length]
    const action = windowOwner === actor
      ? (difficulty === 'easy' && randomInt(10) < 3 ? unoBotAction(state, actor, difficulty) : { type: 'callUno' as const })
      : unoBotAction(state, actor, difficulty)
    if (!action) {
      // Easy bot forgot the UNO call (or has no move): let the tick expire/pass.
      state = tickUno(state, { now: now + 6000 })
      now += 6000
      continue
    }
    const result = unoOnAction(state, actor, action, { now })
    if (!result.ok) throw new Error(`Illegal bot action at seed ${seed}: ${JSON.stringify(action)} -> ${result.error}`)
    state = result.state
    now += 10
  }
  return { winner: state.winnerSocketId!, turns: state.turnCount }
}

const wins = new Map<string, number>()
let totalTurns = 0
for (let game = 0; game < games; game++) {
  const { winner, turns } = playOneGame(baseSeed + game)
  wins.set(winner, (wins.get(winner) ?? 0) + 1)
  totalTurns += turns
  if (verbose) console.log(`game ${game + 1}: winner=${winner} playedCards=${turns}`)
}
console.log(`UNO simulation: ${games} games, ${playersCount} players, avg played cards ${(totalTurns / games).toFixed(1)}`)
for (const [player, count] of [...wins.entries()].sort()) console.log(`  ${player}: ${count} wins`)
