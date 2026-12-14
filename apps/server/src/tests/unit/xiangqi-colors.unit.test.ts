import { afterEach, describe, expect, it, vi } from 'vitest'
import { LobbyStore, serializeRoomForSocket } from '../../modules/rooms/services/room.service.js'

const draw = vi.hoisted(() => vi.fn(() => 0))
vi.mock('node:crypto', async importOriginal => {
  const original = await importOriginal<typeof import('node:crypto')>()
  return { ...original, randomInt: (maximum: number) => maximum === 2 ? draw() : original.randomInt(maximum) }
})
afterEach(() => draw.mockReset().mockReturnValue(0))

describe('Authoritative Xiangqi color draw', () => {
  for (const variant of ['OPEN', 'HIDDEN'] as const) for (const redIndex of [0, 1]) {
    it(`${variant}: allows either player to draw red, enforces turns and draws again on rematch (${redIndex})`, () => {
      const store = new LobbyStore()
      const { room } = store.createRoom({ game: 'XIANGQI', socketId: 'host', nickname: 'Chủ phòng', name: 'Bốc màu', visibility: 'PRIVATE', settings: { xiangqiVariant: variant } })
      store.joinRoom({ code: room.code, socketId: 'guest', nickname: 'Kỳ thủ' })
      const originalOrder = room.players.map(player => player.socketId)
      draw.mockReturnValue(redIndex)
      expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
      expect(room.xiangqiState!.players.r.socketId).toBe(originalOrder[redIndex])
      expect(room.xiangqiState!.players.b.socketId).toBe(originalOrder[1 - redIndex])
      expect(room.players.map(player => player.socketId)).toEqual(originalOrder)
      expect(serializeRoomForSocket(room, 'guest').xiangqiState!.players).toEqual(room.xiangqiState!.players)
      expect(room.xiangqiState!.turn).toBe('r')
      Object.assign(room.xiangqiState!, { startsAt: Date.now() - 1, lastTick: Date.now(), turnDeadlineAt: Date.now() + 60000 })
      const black = room.xiangqiState!.players.b.socketId
      expect(() => store.playXiangqi(black, room.code, 'a3', 'a4')).toThrow(/lượt/)
      room.xiangqiState!.winner = 'DRAW'
      room.players.forEach(player => { player.ready = true })
      draw.mockReturnValue(1 - redIndex)
      expect(store.startGame({ socketId: 'host', code: room.code }).ok).toBe(true)
      expect(room.xiangqiState!.players.r.socketId).toBe(originalOrder[1 - redIndex])
      expect(room.xiangqiState!.moves).toEqual([])
    })
  }
})
