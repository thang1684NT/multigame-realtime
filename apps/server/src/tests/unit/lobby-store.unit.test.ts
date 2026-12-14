import { describe, expect, it } from 'vitest'
import {
  LobbyStore,
  MAX_CHAT_HISTORY,
  MAX_PLAYERS_BY_GAME,
  ROOM_CODE_LENGTH
} from '../../modules/rooms/services/room.service.js'
import { isDefaultAvatarPath } from '../../modules/media/default-avatars.js'

describe('LobbyStore unit tests', () => {
  it('generates 6-character unambiguous uppercase room codes and assigns game capacity', () => {
    const store = new LobbyStore()
    const { room: caroRoom } = store.createRoom({
      socketId: 's1',
      nickname: 'Hòa',
      name: 'Phòng Caro',
      game: 'CARO',
      visibility: 'PUBLIC'
    })
    const { room: pictionaryRoom } = store.createRoom({
      socketId: 's2',
      nickname: 'Minh',
      name: 'Phòng Vẽ',
      game: 'PICTIONARY',
      visibility: 'PRIVATE'
    })

    expect(caroRoom.code).toHaveLength(ROOM_CODE_LENGTH)
    expect(caroRoom.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    expect(caroRoom.maxPlayers).toBe(MAX_PLAYERS_BY_GAME.CARO)
    expect(pictionaryRoom.maxPlayers).toBe(MAX_PLAYERS_BY_GAME.PICTIONARY)
    expect(store.listPublicRooms().map((item) => item.code)).toEqual([caroRoom.code])
  })

  it('transfers host role to the next player when the current host leaves', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'host-1',
      nickname: 'Chủ Cũ',
      name: 'Phòng Chờ',
      game: 'PICTIONARY',
      visibility: 'PUBLIC'
    })
    store.joinRoom({ socketId: 'guest-2', nickname: 'Chủ Mới', code: room.code })

    const outcome = store.leaveRoom('host-1')
    expect(outcome?.updatedRoom?.hostSocketId).toBe('guest-2')
    expect(outcome?.updatedRoom?.players.map((p) => p.nickname)).toEqual(['Chủ Mới'])
  })

  it('caps in-memory room chat history at MAX_CHAT_HISTORY messages', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'host-1',
      nickname: 'Hòa',
      name: 'Phòng Chat Dài',
      game: 'CARO',
      visibility: 'PUBLIC'
    })

    for (let index = 1; index <= MAX_CHAT_HISTORY + 5; index += 1) {
      const res = store.addChatMessage({
        socketId: 'host-1',
        code: room.code,
        text: `Tin nhắn số ${index}`
      })
      expect(res.ok).toBe(true)
    }

    const updated = store.getRoom(room.code)
    expect(updated?.messages).toHaveLength(MAX_CHAT_HISTORY)
    expect(updated?.messages[0]?.text).toBe('Tin nhắn số 6')
    expect(updated?.messages.at(-1)?.text).toBe(`Tin nhắn số ${MAX_CHAT_HISTORY + 5}`)
  })

  it('backfills avatars for legacy bots restored without one, without duplicates in the room', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'legacy-bot-host',
      nickname: 'Bot Cũ',
      name: 'Phòng bot cũ',
      game: 'CHESS',
      visibility: 'PUBLIC'
    })
    // Simulate a bot restored from a checkpoint saved before default avatars existed.
    Object.assign(room.players[0], { isBot: true, botElo: 1500 })
    room.players.push({
      socketId: 'legacy-bot-guest', nickname: 'Bot Khách', joinedAt: new Date().toISOString(),
      isBot: true, botElo: 1600, connected: true
    })

    const [summary] = store.listPublicRooms()
    expect(summary.hostAvatarPath).toBeDefined()
    expect(isDefaultAvatarPath(summary.hostAvatarPath)).toBe(true)
    expect(summary.opponentAvatarPath).toBeDefined()
    expect(isDefaultAvatarPath(summary.opponentAvatarPath)).toBe(true)
    expect(summary.opponentAvatarPath).not.toBe(summary.hostAvatarPath)
    // Persisted on the players themselves, so in-room cards show them too.
    expect(room.players.every(player => player.avatarPath)).toBe(true)
  })

  it('exposes player previews (join order, host flagged) for UNO seat-row cards', () => {
    const store = new LobbyStore()
    const { room } = store.createRoom({
      socketId: 'host-uno',
      nickname: 'Chủ UNO',
      name: 'Phòng UNO',
      game: 'UNO',
      visibility: 'PUBLIC'
    })
    store.joinRoom({ socketId: 'guest-uno', nickname: 'Khách UNO', code: room.code })
    store.addBot(room, 'medium')

    const [summary] = store.listPublicRooms()
    expect(summary.playerCount).toBe(3)
    expect(summary.playerPreviews).toHaveLength(3)
    expect(summary.playerPreviews?.[0]).toMatchObject({ nickname: 'Chủ UNO', isHost: true })
    expect(summary.playerPreviews?.[1].nickname).toBe('Khách UNO')
    expect(summary.playerPreviews?.[2].isHost).toBeUndefined()
  })
})
