import { describe, expect, it } from 'vitest'
import { pictionaryEngine } from '../game-engines/pictionary/pictionary.engine.js'
import { isCloseGuess } from '../game-engines/pictionary/close-guess.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'

function lobby(players = ['a', 'b', 'c']) {
  const store = new LobbyStore()
  const [host, ...others] = players
  const { room } = store.createRoom({ socketId: host!, nickname: host!.toUpperCase(), name: 'Đợt hai ba', game: 'PICTIONARY', visibility: 'PRIVATE' })
  for (const id of others) store.joinRoom({ socketId: id, nickname: id.toUpperCase(), code: room.code })
  const state = () => room.pictionaryState!
  const start = (by = host!) => store.startGame({ socketId: by, code: room.code })
  const join = (id: string) => store.joinRoom({ socketId: id, nickname: id.toUpperCase(), code: room.code })
  const guess = (id: string, text: string) => store.submitPictionaryGuess({ socketId: id, code: room.code, text })
  const stroke = (id: string) => store.applyPictionaryStroke({ socketId: id, code: room.code, stroke: { points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }], color: '#1a2635', size: 6 } })
  const skipBreak = () => { if (state().startsAt) state().startsAt = new Date(Date.now() - 1).toISOString() }
  const playAllRounds = () => {
    while (state().status === 'DRAWING') {
      store.endPictionaryRound({ socketId: room.hostSocketId, code: room.code })
      skipBreak()
    }
  }
  return { store, room, state, start, join, guess, stroke, skipBreak, playAllRounds }
}

describe('near misses', () => {
  it.each([
    ['lâu', 'lâu đài', true],
    ['mèo', 'con mèo', true],
    ['trượt tuyết', 'trượt tuyêt', false],
    ['trượtt tuyết', 'trượt tuyết', true],
    ['con', 'con mèo', false],
    ['bánh', 'bánh mì', false],
    ['con cá', 'con cua', false],
    ['không phải từ này đâu', 'lâu đài', false]
  ])('"%s" for "%s" is close: %s', (guess, secret, expected) => {
    expect(isCloseGuess(guess, secret)).toBe(expected)
  })

  it('keeps a close guess between the server and its sender', () => {
    const { room, state, start, guess } = lobby()
    start()
    state().secretWord = 'lâu đài'
    const result = guess('b', 'lâu')
    expect(result.ok && [result.correct, result.close]).toEqual([false, true])
    expect(room.messages.map((message) => message.text)).not.toContain('lâu')
  })
})

describe('joining and replaying', () => {
  it('lets a friend join a running casual game with a turn at the end', () => {
    const { room, state, start, join, guess } = lobby()
    start()
    expect(join('d').ok).toBe(true)
    expect(room.status).toBe('PLAYING')
    expect(state()).toMatchObject({ roundIndex: 0, totalRounds: 4 })
    expect(state().scores.d).toEqual({ nickname: 'D', score: 0 })
    expect(state().turnOrder.at(-1)!.socketId).toBe('d')
    expect(guess('d', state().secretWord).ok).toBe(true)
  })

  it('still refuses to join a running ranked game', () => {
    const { room, start, join } = lobby()
    start()
    room.settings = { ...room.settings!, mode: 'RANKED' }
    expect(join('d').ok).toBe(false)
  })

  it('starts a rematch with the ready players and leaves the idle one watching', () => {
    const { room, state, start, guess, playAllRounds } = lobby(['a', 'b', 'c', 'd'])
    start()
    playAllRounds()
    for (const player of room.players) player.ready = player.socketId !== 'd'
    expect(start().ok).toBe(true)
    expect(state().totalRounds).toBe(3)
    expect(Object.keys(state().scores).sort()).toEqual(['a', 'b', 'c'])
    expect(guess('d', 'bất kỳ').ok).toBe(false)
  })

  it('does not start a rematch with fewer than three ready players', () => {
    const { room, start, playAllRounds } = lobby(['a', 'b', 'c', 'd'])
    start()
    playAllRounds()
    for (const player of room.players) player.ready = ['a', 'b'].includes(player.socketId)
    expect(start().ok).toBe(false)
  })

  it('gives every player the chosen number of turns', () => {
    const { room, state, start } = lobby()
    room.settings = { ...room.settings!, pictionaryLaps: 2 }
    start()
    expect(state().totalRounds).toBe(6)
    expect(state().turnOrder.map((player) => player.socketId)).toEqual(['a', 'b', 'c', 'a', 'b', 'c'])
    expect(Object.keys(state().scores)).toHaveLength(3)
  })
})

describe('choosing the word', () => {
  it('offers three words to the drawer only, until they put pen to paper', () => {
    const { store, room, state, start, stroke } = lobby()
    start()
    const choices = state().choices!
    expect(new Set(choices).size).toBe(3)
    expect(state().secretWord).toBe(choices[0])
    expect(pictionaryEngine.getPublicState(state(), 'a').choices).toEqual(choices)
    expect(pictionaryEngine.getPublicState(state(), 'b').choices).toBeUndefined()
    const choose = (id: string, word: string) => store.choosePictionaryWord({ socketId: id, code: room.code, word })
    expect(choose('b', choices[1]!).ok).toBe(false)
    expect(choose('a', 'không có trong danh sách').ok).toBe(false)
    expect(choose('a', choices[2]!).ok).toBe(true)
    expect(state().secretWord).toBe(choices[2])
    stroke('a')
    // Clearing the board must not reopen the choice after others have seen the drawing.
    store.clearPictionaryCanvas({ socketId: 'a', code: room.code })
    expect(choose('a', choices[1]!).ok).toBe(false)
    expect(pictionaryEngine.getPublicState(state(), 'a').choices).toBeUndefined()
  })
})

describe('the drawings of a game', () => {
  it('are kept per round and only handed out once the game is over', () => {
    const { store, room, state, start, stroke, skipBreak, playAllRounds } = lobby()
    start()
    const word = state().secretWord
    stroke('a')
    expect(store.pictionaryDrawings({ socketId: 'b', code: room.code }).ok).toBe(false)
    store.endPictionaryRound({ socketId: 'a', code: room.code })
    skipBreak()
    playAllRounds()
    const result = store.pictionaryDrawings({ socketId: 'b', code: room.code })
    expect(result.ok && result.drawings).toMatchObject([{ word, drawer: 'A' }])
    expect(pictionaryEngine.getPublicState(state(), 'b')).toMatchObject({ drawings: 1 })
    expect(pictionaryEngine.getPublicState(state(), 'b')).not.toHaveProperty('gallery')
  })
})
