import { describe, expect, it } from 'vitest'
import { databaseUrl } from '../../config/env.config.js'
import { LobbyStore } from '../../modules/rooms/services/room.service.js'

describe('Cloud foundation and round deadlines', () => {
  it('encodes reserved password characters and scopes PostgreSQL to the game schema', () => {
    const url = new URL(
      databaseUrl({
        DATABASE_HOST: 'localhost',
        DATABASE_USER: 'tester',
        DATABASE_PASSWORD: 'a@b#c:d/?'
      })
    )
    expect(decodeURIComponent(url.password)).toBe('a@b#c:d/?')
    expect(url.searchParams.get('schema')).toBe('multigame')
    expect(url.searchParams.get('sslmode')).toBe('require')
    expect(() => databaseUrl({})).toThrow(/DATABASE_PASSWORD/)
  })

  it('advances expired Pictionary rounds exactly once and rejects ending a finished game', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'a',
      nickname: 'An',
      name: 'Timer',
      game: 'PICTIONARY',
      visibility: 'PRIVATE'
    })
    store.joinRoom({ socketId: 'b', nickname: 'Bình', code: room.code })
    store.joinRoom({ socketId: 'c', nickname: 'Chi', code: room.code })
    store.startGame({ socketId: 'a', code: room.code })
    expect(store.expirePictionaryRounds()).toHaveLength(0)
    for (let round = 0; round < 3; round++) {
      room.pictionaryState!.roundEndsAt = new Date(Date.now() - 1).toISOString()
      expect(store.expirePictionaryRounds()).toHaveLength(1)
      expect(store.expirePictionaryRounds()).toHaveLength(0)
    }
    expect(room.pictionaryState!.status).toBe('FINISHED')
    expect(store.endPictionaryRound({ socketId: 'a', code: room.code }).ok).toBe(false)
  })
})
