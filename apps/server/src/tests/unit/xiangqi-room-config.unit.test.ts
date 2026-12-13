import { describe, expect, it } from 'vitest'
import { LobbyStore } from '../../modules/rooms/services/room.service.js'

describe('Xiangqi room configuration', () => {
  it('sets xiangqi defaults on game change and keeps explicit Casual clocks', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'host', nickname: 'Đỏ', name: 'Config', game: 'CARO', visibility: 'PRIVATE' })
    store.addBot(room, 'hard')
    store.configureRoom('host', room.code, 'XIANGQI', { xiangqiVariant: 'HIDDEN' })
    expect(room.settings).toMatchObject({ xiangqiVariant: 'HIDDEN', timeSeconds: 1200, turnSeconds: 60, increment: 0 })
    expect(room.players[1]).toMatchObject({ isBot: true, botElo: 2500 })
    const botName = room.players[1].nickname
    expect(botName).toEqual(expect.any(String))
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
    room.xiangqiState!.winner = 'DRAW'
    store.configureRoom('host', room.code, 'XIANGQI', { xiangqiVariant: 'OPEN', timeSeconds: 300, turnSeconds: 30, increment: 2 })
    expect(room.settings).toMatchObject({ xiangqiVariant: 'OPEN', timeSeconds: 300, turnSeconds: 30, increment: 2 })
    expect(room.players[1].nickname).toBe(botName)
    expect(room.xiangqiState).toBeNull()
    expect(store.startGame({ socketId: 'host', code: room.code })).toMatchObject({ ok: false, error: expect.stringMatching(/sẵn sàng/) })
    room.players[0].ready = true
    expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
    expect(room.xiangqiState).toMatchObject({ variant: 'OPEN', remaining: { r: 300000, b: 300000 }, turnSeconds: 30, incrementMs: 2000 })
  })

  it('removes old ratings and variant when switching games and always fixes Ranked clocks', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({ socketId: 'host', nickname: 'Đỏ', name: 'Config', game: 'XIANGQI', visibility: 'PRIVATE' })
    room.players[0].rating = 1300
    room.players[0].placementPlayed = 10
    room.settings.chessPool = 'RAPID'
    // Chess and Caro rooms are Casual-only; Ranked lives in matchmaking.
    store.configureRoom('host', room.code, 'CHESS', {})
    expect(room.settings).not.toHaveProperty('xiangqiVariant')
    expect(room.settings).not.toHaveProperty('chessPool')
    expect(room.players[0].rating).toBeUndefined()
    expect(room.players[0].placementPlayed).toBeUndefined()
    store.configureRoom('host', room.code, 'XIANGQI', { mode: 'RANKED', xiangqiVariant: 'HIDDEN', timeSeconds: 30, turnSeconds: 10, increment: 60 })
    expect(room.settings).toMatchObject({ mode: 'RANKED', xiangqiVariant: 'HIDDEN', timeSeconds: 1200, turnSeconds: 60, increment: 0 })
  })
})
