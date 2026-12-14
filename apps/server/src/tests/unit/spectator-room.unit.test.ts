import { describe, expect, it } from 'vitest'
import { LobbyStore } from '../../modules/rooms/services/room.service.js'

function playing(game: 'CHESS' | 'CARO') {
  const store = new LobbyStore()
  const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Live match', game, visibility: 'PUBLIC' })
  expect(store.joinRoom({ socketId: 'b', nickname: 'Bình', code: room.code }).ok).toBe(true)
  expect(store.startGame({ socketId: 'a', code: room.code }).ok).toBe(true)
  return { store, room }
}
describe.each(['CHESS', 'CARO'] as const)('%s spectators', game => {
  it('lists a full live room and joins as a spectator without taking a player seat', () => {
    const { store, room } = playing(game)
    expect(store.listPublicRooms()[0]).toMatchObject({ status: 'PLAYING', allowSpectators: true, playerCount: 2 })
    expect(store.joinRoom({ socketId: 'viewer', nickname: 'Chi', code: room.code, spectator: true }).ok).toBe(true)
    expect(room.players).toHaveLength(2)
    expect(room.spectators).toHaveLength(1)
    expect(store.listPublicRooms()[0].spectatorCount).toBe(1)
    const before = structuredClone(room.chessState ?? room.caroState)
    if (game === 'CHESS') expect(() => store.playChess('viewer', room.code, 'e2', 'e4')).toThrow('Bạn không ở trong ván cờ vua.')
    else expect(store.applyCaroMove({ socketId: 'viewer', code: room.code, row: 7, col: 7 }).ok).toBe(false)
    expect(room.chessState ?? room.caroState).toEqual(before)
    store.leaveRoom('viewer')
    expect(room.players).toHaveLength(2)
    expect(room.spectators).toHaveLength(0)
  })
  it('enforces spectator settings, passwords and room locks', () => {
    const { store, room } = playing(game)
    room.settings!.allowSpectators = false
    expect(store.listPublicRooms()).toHaveLength(0)
    expect(store.joinRoom({ socketId: 'v', nickname: 'Chi', code: room.code, spectator: true }).ok).toBe(false)
    room.settings!.allowSpectators = true
    room.settings!.locked = true
    expect(store.joinRoom({ socketId: 'v', nickname: 'Chi', code: room.code, spectator: true }).ok).toBe(false)
  })
  it('publishes the current room format without exposing private settings', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Custom room', game, visibility: 'PUBLIC', password: 'private-room' })
    store.configureRoom('a', room.code, game, { timeSeconds: 420, increment: 3, turnSeconds: 45 })
    const summary = store.listPublicRooms()[0]
    expect(summary).toMatchObject({ timeSeconds: 420, increment: 3, turnSeconds: 45, playerCount: 1, maxPlayers: 2, hasPassword: true })
    expect(summary).not.toHaveProperty('passwordHash')
    expect(summary).not.toHaveProperty('settings')
  })
  it('permits viewing a matchmaking room while keeping its player seats locked', () => {
    const { store, room } = playing(game)
    room.matchmakingManaged = true
    room.settings!.locked = true
    expect(store.joinRoom({ socketId: 'v', nickname: 'Chi', code: room.code }).ok).toBe(false)
    expect(store.joinRoom({ socketId: 'v', nickname: 'Chi', code: room.code, spectator: true }).ok).toBe(true)
    expect(room.players).toHaveLength(2)
  })
  it('rejects converting a user room to Ranked and gives bots ordinary random player names', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'a', nickname: 'An', name: 'Practice', game, visibility: 'PUBLIC' })
    expect(() => store.configureRoom('a', room.code, game, { mode: 'RANKED' })).toThrow('chỉ hỗ trợ chơi vui')
    expect(room.settings?.mode).toBe('CASUAL')
    if (game === 'CHESS') store.addChessBot(room, 1000)
    else store.addBot(room, 'medium')
    const bot = room.players[1]
    expect(bot.isBot).toBe(true)
    expect(bot.nickname).not.toMatch(/bot|stockfish/i)
    expect(bot.nickname).not.toBe(room.players[0].nickname)
    expect(bot.nickname.length).toBeLessThanOrEqual(24)
  })
})
