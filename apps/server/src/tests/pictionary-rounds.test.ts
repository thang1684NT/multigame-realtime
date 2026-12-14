import { describe, expect, it } from 'vitest'
import { loadVietnameseWords, normalizeVietnamese, wordsForLevel } from '../game-engines/pictionary/pictionary.engine.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { stateDiff } from '../realtime/room-runtime.js'

function startGame() {
  const store = new LobbyStore()
  const { room } = store.createRoom({ socketId: 'a', nickname: 'A', name: 'Lượt chơi', game: 'PICTIONARY', visibility: 'PRIVATE' })
  store.joinRoom({ socketId: 'b', nickname: 'B', code: room.code })
  store.joinRoom({ socketId: 'c', nickname: 'C', code: room.code })
  const start = () => store.startGame({ socketId: 'a', code: room.code })
  start()
  const state = () => room.pictionaryState!
  /** Pretends the round opened this many seconds ago. */
  const age = (seconds: number) => { state().roundEndsAt = new Date(Date.now() + (state().roundDurationSec - seconds) * 1000).toISOString() }
  const stroke = (fill?: boolean) => store.applyPictionaryStroke({ socketId: 'a', code: room.code, stroke: { points: [{ x: 0.5, y: 0.5 }], color: '#2563eb', size: 6, fill } })
  return { store, room, state, start, age, stroke }
}

describe('a drawer who never starts', () => {
  it('loses the turn after twenty seconds with a blank board', () => {
    const { store, room, state, age } = startGame()
    age(19)
    expect(store.skipIdlePictionaryRoom(room.code)).toBeNull()
    age(21)
    expect(store.skipIdlePictionaryRoom(room.code)).toMatchObject({ finished: false })
    expect(state()).toMatchObject({ roundIndex: 1, drawerSocketId: 'b' })
    expect(room.messages.at(-1)!.text).toBe('A chưa vẽ, chuyển sang lượt sau.')
  })

  it('keeps it once anything has been drawn, even if the board is cleared again', () => {
    const { store, room, age, stroke } = startGame()
    stroke()
    store.clearPictionaryCanvas({ socketId: 'a', code: room.code })
    age(40)
    expect(store.skipIdlePictionaryRoom(room.code)).toBeNull()
  })

  it('is skipped sooner when disconnected', () => {
    const { store, room, age } = startGame()
    room.players[0]!.connected = false
    age(9)
    expect(store.skipIdlePictionaryRoom(room.code)).toMatchObject({ finished: false })
    expect(room.messages.at(-1)!.text).toBe('A mất kết nối, chuyển sang lượt sau.')
  })
})

describe('the word bank', () => {
  it('has a few hundred distinct words split into three levels', () => {
    const all = loadVietnameseWords()
    expect(all.length).toBeGreaterThanOrEqual(350)
    expect(new Set(all.map((word) => normalizeVietnamese(word).replace(/ /g, ''))).size).toBe(all.length)
    for (const level of ['easy', 'medium', 'hard'] as const) expect(wordsForLevel(level).length).toBeGreaterThanOrEqual(50)
  })

  it('draws from the chosen level only', () => {
    const { room, state, start } = startGame()
    state().status = 'FINISHED'
    room.settings = { ...room.settings!, pictionaryLevel: 'hard' }
    for (const player of room.players) player.ready = true
    expect(start().ok).toBe(true)
    for (const word of state().choices!) expect(wordsForLevel('hard')).toContain(word)
  })

  it('does not offer the words of the previous game again in a rematch', () => {
    const { room, state, start } = startGame()
    const played = state().secretWord
    state().status = 'FINISHED'
    for (const player of room.players) player.ready = true
    start()
    expect(state().usedWords).toContain(played)
    expect(state().choices).not.toContain(played)
  })
})

describe('fill and saving', () => {
  it('keeps the fill flag for everyone who receives the board', () => {
    const { state, stroke } = startGame()
    stroke(true)
    expect(state().strokes[0]!.fill).toBe(true)
  })

  it('saves only the new entries of a list that grew', () => {
    const before = { strokes: [{ points: [1, 2] }] }
    const after = { strokes: [{ points: [1, 2, 3, 4] }] }
    expect(stateDiff(before, after)).toEqual([
      { path: ['strokes', '0', 'points', '2'], value: 3 },
      { path: ['strokes', '0', 'points', '3'], value: 4 }
    ])
  })
})
