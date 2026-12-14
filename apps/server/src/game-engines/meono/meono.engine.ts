import { randomBytes, randomInt } from 'node:crypto'
import { z } from 'zod'
import type { PlayerInfo } from '@multigame/contracts'
import { meoCards, type MeoAction, type MeoKind, type MeoView } from '@multigame/contracts/meono'
import { PublicError } from '../../shared/errors/public.error.js'
import { act, react, remember, type Memory } from './upstream/bot.js'
import { apply, check, eventFor, Kinds, noped, setup, targetOf, view, waitingOn, type Action, type Event, type State } from './upstream/engine.js'

const card = z.number().int().min(0).max(55)
const index = z.number().int().min(0).max(56)
export const meoAction = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('play'), cards: z.array(card).min(1).max(3), target: z.number().int().min(0).max(4).optional(), named: z.enum(Kinds).optional() }),
  z.strictObject({ t: z.literal('nope'), card, id: z.number().int().nonnegative() }),
  z.strictObject({ t: z.literal('draw') }),
  z.strictObject({ t: z.literal('defuse'), card }), z.strictObject({ t: z.literal('give'), card }),
  z.strictObject({ t: z.literal('place'), index }), z.strictObject({ t: z.literal('pick'), index })
])

// Stable seat indices survive reconnects, eliminations and departures. Only the server stores this object.
export interface MeoGame {
  core: State
  seats: PlayerInfo[]
  startsAt: number
  revision: number
  deadline: number
  botAt: number | null
  turnMs: number
  memory: Memory[]
  peek: MeoKind[]
  top: MeoKind | null
  log: string[]
  last: string
  eliminated: number[]
  idle: number[]
}

function schedule(game: MeoGame, now: number) {
  const { core, seats } = game
  const actor = waitingOn(core)
  const window = core.phase.t === 'window'
  game.deadline = core.phase.t === 'over' ? 0 : now + (window ? 5000 : core.phase.t === 'turn' ? game.turnMs : 15000)
  const bot = actor === null ? undefined : seats[actor]
  // Choose once per decision so scheduler ticks never shorten or restart the pause.
  if (window && seats.some((p, i) => p.isBot && core.players[i].alive)) {
    game.botAt = now + randomInt(1600, 3201)
  } else if (bot?.isBot) {
    game.botAt = Math.min(now + randomInt(2200, 4201), game.deadline)
  } else {
    game.botAt = null
  }
}

export function startMeo(players: PlayerInfo[], startsAt: number, turnSeconds = 30): MeoGame {
  const seed = randomBytes(16)
  const game: MeoGame = {
    core: setup(players.length, [seed.readUInt32LE(), seed.readUInt32LE(4), seed.readUInt32LE(8), seed.readUInt32LE(12)]),
    seats: structuredClone(players), startsAt, revision: 0, deadline: 0, botAt: null,
    turnMs: (turnSeconds || 30) * 1000, memory: players.map(() => []), peek: [], top: null,
    log: ['Đã xáo bài và chia 8 lá mỗi người.'], last: 'deal', eliminated: [], idle: players.map(() => 0)
  }
  schedule(game, startsAt)
  return game
}

export function meoView(g: MeoGame, socketId: string): MeoView {
  const seat = g.seats.findIndex(p => p.socketId === socketId)
  const v = view(g.core, seat < 0 ? null : seat)
  const ph = v.phase
  return {
    startsAt: g.startsAt, revision: g.revision, deadline: g.deadline, current: v.current, turns: v.turns,
    me: v.me, hand: v.hand, deck: v.deck, kittens: v.kittens, waiting: waitingOn(v), phase: ph.t,
    peek: seat === v.current && ph.t === 'turn' ? [...g.peek] : [], top: g.top, log: g.log.slice(-24), last: g.last,
    seats: v.players.map(p => ({ socketId: g.seats[p.id].socketId, nickname: g.seats[p.id].nickname,
      bot: !!g.seats[p.id].isBot, cards: p.cards, alive: p.alive,
      place: !p.alive ? g.seats.length - g.eliminated.indexOf(p.id) : ph.t === 'over' ? 1 : undefined })),
    ...(ph.t === 'over' && { winner: ph.winner }),
    ...(ph.t === 'steal' && { victim: ph.victim }),
    ...(ph.t === 'window' && { window: { id: ph.id, count: ph.pending.cards.length, target: targetOf(v), named: ph.pending.named, blocked: noped(ph) } })
  }
}

function describe(g: MeoGame, e: Event) {
  const name = (i: number) => g.seats[i].nickname
  switch (e.t) {
    case 'played': {
      const p = e.pending
      g.top = p.cards[0].kind
      return `${name(p.player)} đánh ${p.cards.length > 1 ? p.cards.length + ' × ' : ''}${meoCards[g.top][0]}${e.at === null ? '' : ' → ' + name(e.at)}${p.named ? ' · gọi ' + meoCards[p.named][0] : ''}`
    }
    case 'resolved': return e.noped ? 'Hành động đã bị chặn.' : ''
    case 'noped': g.top = 'nope'; return `${name(e.player)} đánh Không!`
    case 'drew': return `${name(e.player)} rút ${e.card?.kind === 'exploding-kitten' ? 'phải Mèo Nổ!' : 'một lá.'}`
    case 'defused': g.top = 'defuse'; return `${name(e.player)} đã gỡ bom.`
    case 'placed': return `${name(e.player)} đã giấu lại Mèo Nổ.`
    case 'shuffled': return 'Chồng rút đã được xáo lại.'
    case 'saw': return `${name(e.player)} xem trước chồng rút.`
    case 'moved': return `${name(e.to)} nhận một lá từ ${name(e.from)}.`
    case 'missed': return `${name(e.player)} không lấy được bài.`
    case 'out': case 'exploded':
      g.eliminated.push(e.player)
      return `${name(e.player)} ${e.t === 'exploded' ? 'đã nổ!' : e.why === 'time' ? 'bị loại do vắng lượt.' : 'rời cuộc chơi.'}`
  }
}

function advance(g: MeoGame, move: Action, now: number) {
  const previous = g.core
  const { state, events } = apply(previous, move)
  g.core = state
  g.revision++
  if (move.t !== 'out' || previous.current !== state.current) g.peek = []
  for (const event of events) {
    g.last = event.t
    if (event.t === 'saw') g.peek = event.cards.map(c => c.kind)
    for (const [i, seat] of g.seats.entries()) {
      if (seat.isBot) g.memory[i] = remember(g.memory[i], eventFor(event, i), i)
    }
    const text = describe(g, event)
    if (text) g.log.push(text)
  }
  if (state.phase.t === 'over') g.log.push(`${g.seats[state.phase.winner].nickname} sống sót cuối cùng!`)
  if (g.log.length > 512) g.log.splice(0, g.log.length - 512)
  if (move.t !== 'out' || previous.current !== state.current || previous.phase.t !== state.phase.t) schedule(g, now)
}

export function leaveMeo(g: MeoGame, socketId: string, now = Date.now()) {
  const player = g.seats.findIndex(p => p.socketId === socketId)
  if (g.core.phase.t !== 'over' && g.core.players[player]?.alive) advance(g, { t: 'out', player, why: 'left' }, now)
}

export function playMeo(g: MeoGame, socketId: string, action: MeoAction, now = Date.now()) {
  const player = g.seats.findIndex(p => p.socketId === socketId)
  if (!g.core.players[player]?.alive) throw new PublicError(403, 'MEONO_SEAT', 'Bạn chỉ có thể theo dõi ván này.')
  if (now < g.startsAt || now >= g.deadline) throw new PublicError(409, 'MEONO_CLOCK', 'Lượt chưa bắt đầu hoặc đã hết giờ.')
  const move = { ...action, player }
  if (check(g.core, move)) throw new PublicError(409, 'MEONO_MOVE', 'Lượt hoặc lựa chọn không hợp lệ. Hãy kiểm tra lại bàn.')
  advance(g, move, now)
  g.idle[player] = 0
}

export function meoDeadline(g: MeoGame) {
  return g.core.phase.t === 'over' ? Infinity : Math.min(g.deadline, g.botAt ?? Infinity)
}

const rand = () => randomInt(0x100000000) / 0x100000000
export function tickMeo(g: MeoGame, now = Date.now()) {
  if (now < meoDeadline(g) || now < g.startsAt) return false
  const s = g.core, ph = s.phase
  g.botAt = null
  if (ph.t === 'window') {
    if (now >= g.deadline) advance(g, { t: 'expire', id: ph.id }, now)
    else {
      for (const [i, seat] of g.seats.entries()) {
        if (!seat.isBot || !s.players[i].alive || (seat.difficulty === 'easy' && rand() < .7)) continue
        const reply = react(view(s, i), rand)
        if (reply) { advance(g, reply, now); return true }
      }
      // Commit the single reaction decision even if every bot passed.
    }
    return true
  }
  const player = waitingOn(s)
  if (player === null) return false
  const seat = g.seats[player]
  const v = view(s, player)
  let move: Action
  if (seat.isBot) {
    const easy = seat.difficulty === 'easy'
    const memory = easy ? [] : seat.difficulty === 'hard' ? g.memory[player] : g.memory[player].slice(0, 1)
    move = easy && ph.t === 'turn' && rand() < .65 ? { t: 'draw', player } : act(v, memory, rand)
  } else if (++g.idle[player] >= 3) move = { t: 'out', player, why: 'time' }
  else if (ph.t === 'turn') move = { t: 'draw', player }
  else if (ph.t === 'place') move = { t: 'place', player, index: randomInt(v.deck + 1) }
  else move = act(v, [], rand)
  advance(g, move, now)
  return true
}
