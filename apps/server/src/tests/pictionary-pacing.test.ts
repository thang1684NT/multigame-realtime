import { describe, expect, it } from 'vitest'
import { PICTIONARY_BREAK_SECONDS } from '../game-engines/pictionary/pictionary.engine.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'

/** A running game where `a` draws first and the turns follow the join order. */
function startGame(players = ['a', 'b', 'c']) {
  const store = new LobbyStore()
  const [host, ...others] = players
  const { room } = store.createRoom({ socketId: host!, nickname: host!.toUpperCase(), name: 'Nhịp chơi', game: 'PICTIONARY', visibility: 'PRIVATE' })
  for (const id of others) store.joinRoom({ socketId: id, nickname: id.toUpperCase(), code: room.code })
  store.startGame({ socketId: host!, code: room.code })
  const state = () => room.pictionaryState!
  const guessRight = (id: string) => store.submitPictionaryGuess({ socketId: id, code: room.code, text: state().secretWord })
  const stroke = (id: string) => store.applyPictionaryStroke({ socketId: id, code: room.code, stroke: { points: [{ x: 0.5, y: 0.5 }], color: '#1a2635', size: 6 } })
  const skipBreak = () => { state().startsAt = new Date(Date.now() - 1).toISOString() }
  return { store, room, state, guessRight, stroke, skipBreak }
}

describe('Pictionary round pacing', () => {
  it('moves on as soon as every guesser has the word', () => {
    const { state, guessRight } = startGame()
    const word = state().secretWord
    const first = guessRight('b')
    expect(first.ok && first.roundEnd).toBeFalsy()
    expect(state().roundIndex).toBe(0)
    const last = guessRight('c')
    expect(last.ok && last.roundEnd).toMatchObject({ revealedWord: word, finished: false, nextDrawerNickname: 'B' })
    expect(state()).toMatchObject({ roundIndex: 1, status: 'DRAWING', revealedWord: word, lastRound: { correct: 2, total: 2 } })
  })

  it('does not wait for a guesser who is disconnected', () => {
    const { room, state, guessRight } = startGame()
    room.players.find((player) => player.socketId === 'c')!.connected = false
    guessRight('b')
    expect(state().roundIndex).toBe(1)
  })

  it('gives a short break before the next round accepts drawing or guesses', () => {
    const { state, guessRight, stroke, skipBreak } = startGame()
    guessRight('b')
    guessRight('c')
    const wait = Date.parse(state().startsAt!) - Date.now()
    expect(wait).toBeGreaterThan((PICTIONARY_BREAK_SECONDS - 1) * 1000)
    // The round clock starts after the break, so nobody loses drawing time to it.
    expect(Date.parse(state().roundEndsAt) - Date.parse(state().startsAt!)).toBe(state().roundDurationSec * 1000)
    expect(stroke('b').ok).toBe(false)
    expect(guessRight('a').ok).toBe(false)
    skipBreak()
    expect(stroke('b').ok).toBe(true)
  })
})

describe('Pictionary when a player leaves', () => {
  it('keeps the game and scores going without a guesser', () => {
    const { store, room, state, guessRight } = startGame(['a', 'b', 'c', 'd'])
    guessRight('b')
    store.leaveRoom('c')
    expect(room.status).toBe('PLAYING')
    expect(state()).toMatchObject({ roundIndex: 0, totalRounds: 3 })
    expect(Object.keys(state().scores).sort()).toEqual(['a', 'b', 'd'])
    expect(state().scores.b!.score).toBeGreaterThan(0)
    expect(state().turnOrder.map((player) => player.socketId)).toEqual(['a', 'b', 'd'])
  })

  it('ends the round when the drawer leaves and gives the turn to the next player', () => {
    const { store, room, state } = startGame()
    const word = state().secretWord
    store.leaveRoom('a')
    expect(room.status).toBe('PLAYING')
    expect(state()).toMatchObject({ roundIndex: 1, drawerSocketId: 'b', revealedWord: word, status: 'DRAWING' })
    expect(Object.keys(state().scores).sort()).toEqual(['b', 'c'])
  })

  it('ends the round when the only player still guessing leaves', () => {
    const { store, state, guessRight } = startGame()
    guessRight('b')
    store.leaveRoom('c')
    expect(state()).toMatchObject({ roundIndex: 1, drawerSocketId: 'b' })
  })

  it('finishes the game when the last drawer leaves', () => {
    const { store, room, state, skipBreak } = startGame()
    for (const id of ['a', 'b']) {
      store.endPictionaryRound({ socketId: id === 'a' ? 'a' : 'b', code: room.code })
      skipBreak()
    }
    expect(state().drawerSocketId).toBe('c')
    store.leaveRoom('c')
    expect(state().status).toBe('FINISHED')
  })

  it('still cancels the game when only one player would remain, and in ranked play', () => {
    const alone = startGame()
    alone.store.leaveRoom('b')
    alone.store.leaveRoom('c')
    expect(alone.room).toMatchObject({ status: 'WAITING', pictionaryState: null })
    const ranked = startGame()
    ranked.room.settings = { ...ranked.room.settings!, mode: 'RANKED' }
    ranked.store.leaveRoom('c')
    expect(ranked.room).toMatchObject({ status: 'WAITING', pictionaryState: null })
  })
})
