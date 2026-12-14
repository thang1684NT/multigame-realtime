import { describe, expect, it } from 'vitest'
import { configSchema, defaults, roomTargets } from '../modules/rooms/services/virtual-config.js'

describe('adaptive virtual room targets', () => {
  it('keeps the original inclusive cutoffs for new and legacy game settings', () => {
    const config = defaults(10, 5, [])
    const { CHESS, XIANGQI } = config.games
    CHESS.adaptive = XIANGQI.adaptive = true
    delete CHESS.adaptiveTiers
    const restored = configSchema.parse(config).games.CHESS
    expect(restored.adaptiveTiers).toEqual(XIANGQI.adaptiveTiers)
    for (const settings of [CHESS, restored, XIANGQI]) {
      for (const [start, end, waiting, exhibition] of [
        [0, 5, 10, 5], [6, 15, 8, 4], [16, 30, 6, 3], [31, 50, 4, 2], [51, 100, 2, 0], [101, 1000, 0, 0]
      ]) {
        expect(roomTargets(settings, start, true)).toEqual({ waiting, exhibition })
        expect(roomTargets(settings, end, true)).toEqual({ waiting, exhibition })
      }
    }
  })

  it('rounds independent percentages, including exhibition rooms beyond the old cutoff', () => {
    const config = defaults(7, 5, [])
    config.games.CHESS.adaptive = true
    config.games.CHESS.adaptiveTiers = [
      { maxOnline: 0, waitingPercent: 0, exhibitionPercent: 100 },
      { maxOnline: 120, waitingPercent: 50, exhibitionPercent: 25 }
    ]
    const { CHESS, XIANGQI } = configSchema.parse(config).games
    expect(roomTargets(CHESS, 0, true)).toEqual({ waiting: 0, exhibition: 5 })
    expect(roomTargets(CHESS, 1, true)).toEqual({ waiting: 4, exhibition: 1 })
    expect(roomTargets(CHESS, 120, true)).toEqual({ waiting: 4, exhibition: 1 })
    expect(roomTargets(CHESS, 121, true)).toEqual({ waiting: 0, exhibition: 0 })
    expect(roomTargets(CHESS, 1, false)).toEqual({ waiting: 0, exhibition: 0 })
    expect(roomTargets(XIANGQI, 121, true)).toEqual({ waiting: 7, exhibition: 5 })
    expect(roomTargets(XIANGQI, 0, false)).toEqual({ waiting: 0, exhibition: 0 })
  })

  it('rejects malformed tiers even while adaptation is off', () => {
    const config = defaults(1, 1, [])
    const tier = { maxOnline: 3, waitingPercent: 50, exhibitionPercent: 75 }
    for (const adaptiveTiers of [
      null, [], Array.from({ length: 11 }, (_, maxOnline) => ({ ...tier, maxOnline })),
      [tier, tier], [tier, { ...tier, maxOnline: 2 }], [{ ...tier, maxOnline: -1 }],
      [{ ...tier, maxOnline: 1_000_001 }], [{ ...tier, maxOnline: 1.5 }], [{ ...tier, maxOnline: '3' }],
      [{ ...tier, waitingPercent: -1 }], [{ ...tier, waitingPercent: 1.5 }], [{ ...tier, exhibitionPercent: 101 }],
      [{ maxOnline: 3, waitingPercent: 50 }], [{ ...tier, extra: true }]
    ]) {
      const games = { ...config.games, CHESS: { ...config.games.CHESS, adaptiveTiers } }
      expect(configSchema.safeParse({ ...config, games }).success).toBe(false)
    }
  })
})
