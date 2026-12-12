import { afterAll, describe, expect, it } from 'vitest'
import { XiangqiBots } from '../infrastructure/bots/xiangqi-bots.service.js'
import { moveXiangqi, startXiangqi, xiangqiBotPosition } from '../game-engines/xiangqi/xiangqi.engine.js'

const engines = new XiangqiBots()
const players = { r: { socketId: 'red', nickname: 'Đỏ' }, b: { socketId: 'black', nickname: 'Đen' } }
afterAll(() => engines.close())

describe('Official xiangqi engines', () => {
  for (const variant of ['OPEN', 'HIDDEN'] as const) {
    it(`${variant} reads application FEN and plays legal moves, including a hidden capture pool`, async () => {
      expect(engines.available(variant)).toBe(true)
      const { state, vault } = startXiangqi(players, variant)
      if (variant === 'HIDDEN') {
        moveXiangqi(state, vault, 'red', 'b2', 'b9')
        expect(state.captures[0]).toMatchObject({ revealed: false, identity: null })
      }
      for (let ply = 0; ply < 4; ply++) {
        const position = xiangqiBotPosition(state, vault)
        const chosen = await engines.choose(state, position, 3000, () => true)
        expect(position.legal).toContain(chosen)
        expect(moveXiangqi(state, vault, state.players[state.turn].socketId, chosen!.slice(0, 2), chosen!.slice(2))).toBe(true)
      }
      expect(await engines.choose(state, xiangqiBotPosition(state, vault), 3000, () => false)).toBeUndefined()
    }, 30000)
  }
})
