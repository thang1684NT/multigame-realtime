import { afterEach, describe, expect, it } from 'vitest'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { VirtualRoomsService, pickVirtualClock, pickVirtualRoomName, VIRTUAL_ROOM_NAME_TEMPLATES, virtualMoveDelayMs, virtualReadyDelayMs, virtualRoomsPerGameFromEnv } from '../modules/rooms/services/virtual-rooms.service.js'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'

function fakeIo() {
  const emitted: Array<{ socketId: string; reason: unknown }> = []
  const io = {
    to: (socketId: string) => ({
      emit: (_event: string, payload?: { reason?: unknown }) => { emitted.push({ socketId, reason: payload?.reason }) }
    }),
    sockets: { sockets: new Map() }
  }
  return { io: io as never, emitted }
}

describe('virtual (system-seeded) casual rooms', () => {
  let service: VirtualRoomsService | undefined
  afterEach(() => { service?.stop(); service = undefined })

  function setup(perGame = 1, botVsBotPerGame = 0) {
    const store = new LobbyStore()
    const { io, emitted } = fakeIo()
    service = new VirtualRoomsService({ io, store, publish: () => {} }, { perGame, botVsBotPerGame, games: ['CHESS'], startTimer: false })
    return { store, emitted }
  }

  it('stays disabled unless VIRTUAL_ROOMS_PER_GAME is set', () => {
    expect(virtualRoomsPerGameFromEnv({} as NodeJS.ProcessEnv)).toBe(0)
    expect(virtualRoomsPerGameFromEnv({ VIRTUAL_ROOMS_PER_GAME: '3' } as NodeJS.ProcessEnv)).toBe(3)
    expect(virtualRoomsPerGameFromEnv({ VIRTUAL_ROOMS_PER_GAME: '999' } as NodeJS.ProcessEnv)).toBe(50)
    expect(virtualRoomsPerGameFromEnv({ VIRTUAL_ROOMS_PER_GAME: 'abc' } as NodeJS.ProcessEnv)).toBe(0)
  })

  it('creates a waiting room with a stable bot persona for a 60-120 minute lifetime', async () => {
    const { store } = setup()
    await service!.tick()
    const rooms = store.allRooms().filter(room => room.virtualRoom)
    expect(rooms).toHaveLength(1)
    const room = rooms[0]
    expect(room.game).toBe('CHESS')
    expect(room.visibility).toBe('PUBLIC')
    expect(room.status).toBe('WAITING')
    expect(room.settings?.mode).toBe('CASUAL')
    const bot = room.players[0]
    expect(bot.isBot).toBe(true)
    expect(bot.ready).toBe(false)
    expect(bot.nickname).toMatch(/^.+ .+\d{2}$/u)
    expect([1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750]).toContain(bot.botElo)
    const now = Date.now()
    expect(room.virtualExpiresAt).toBeGreaterThan(now + 59 * 60000)
    expect(room.virtualExpiresAt).toBeLessThanOrEqual(now + 121 * 60000)
    expect(service!.listVirtualRooms()).toEqual([expect.objectContaining({ code: room.code, nickname: bot.nickname, elo: bot.botElo })])
    // Ticking again does not create duplicates or change the persona.
    await service!.tick()
    expect(store.allRooms().filter(r => r.virtualRoom)).toHaveLength(1)
    expect(room.players[0].nickname).toBe(bot.nickname)
  })

  it('hesitates before accepting, then starts the game once the bot accepts', async () => {
    const { store } = setup()
    await service!.tick()
    const room = store.allRooms().find(r => r.virtualRoom)!
    const bot = room.players[0]
    const joined = store.joinRoom({ socketId: 'human-1', nickname: 'Người chơi', code: room.code })
    expect(joined.ok).toBe(true)
    const human = joined.ok ? room.players.find(player => player.socketId === 'human-1')! : undefined
    expect(human).toBeTruthy()
    human!.ready = true
    const before = Date.now()
    await service!.tick(before)
    // First tick only arms the hesitation deadline; the game must not have started yet.
    expect(room.virtualBotReadyAt).toBeGreaterThanOrEqual(before + 3000)
    expect(bot.ready).toBe(false)
    expect(room.matchId).toBeUndefined()
    room.virtualBotReadyAt = Date.now() - 1
    await service!.tick()
    expect(bot.ready).toBe(true)
    expect(room.matchId).toBeTruthy()
    expect(room.chessState).toBeTruthy()
    expect(room.status).toBe('PLAYING')
  })

  it('dissolves an expired waiting room and notifies the waiting human', async () => {
    const { store, emitted } = setup()
    await service!.tick()
    const room = store.allRooms().find(r => r.virtualRoom)!
    store.joinRoom({ socketId: 'human-1', nickname: 'Người chơi', code: room.code })
    room.virtualExpiresAt = Date.now() - 1
    await service!.tick()
    expect(store.getRoom(room.code)).toBeUndefined()
    expect(emitted).toEqual([expect.objectContaining({ socketId: 'human-1' })])
    expect(String(emitted[0].reason)).toContain('kết thúc')
  })

  it('maintains bot-vs-bot exhibition rooms that auto-start, finish and are replaced', async () => {
    const { store } = setup(1, 1)
    await service!.tick()
    const rooms = store.allRooms().filter(r => r.virtualRoom)
    expect(rooms).toHaveLength(2)
    const exhibition = rooms.find(r => r.virtualBotVsBot)!
    expect(exhibition).toBeTruthy()
    expect(exhibition.players).toHaveLength(2)
    expect(exhibition.players.every(player => player.isBot)).toBe(true)
    expect(exhibition.players[0].nickname).not.toBe(exhibition.players[1].nickname)
    expect(service!.listVirtualRooms().some(r => r.botVsBot && r.code === exhibition.code)).toBe(true)
    // Both bots accept after the hesitation window, then the game starts on its own.
    exhibition.virtualBotReadyAt = Date.now() - 1
    await service!.tick()
    expect(exhibition.status).toBe('PLAYING')
    expect(exhibition.chessState).toBeTruthy()
    expect(exhibition.matchId).toBeTruthy()
    // A winner ends the exhibition shortly after; a fresh room replaces it.
    exhibition.chessState!.winner = 'w'
    await service!.tick()
    expect(store.getRoom(exhibition.code)).toBeTruthy()
    exhibition.virtualFinishedAt = Date.now() - 1
    await service!.tick()
    expect(store.getRoom(exhibition.code)).toBeUndefined()
    await service!.tick()
    const replacements = store.allRooms().filter(r => r.virtualRoom && r.virtualBotVsBot)
    expect(replacements).toHaveLength(1)
    expect(replacements[0].code).not.toBe(exhibition.code)
  })

  it('spreads seeded rooms across clock presets instead of only the 20+0 default', () => {
    const allowed = new Set(Object.values(CASUAL_CLOCKS).map(p => `${p.seconds}+${p.increment}/${p.turnSeconds}`))
    const seen = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const clock = pickVirtualClock()
      const key = `${clock.timeSeconds}+${clock.increment}/${clock.turnSeconds}`
      expect(allowed.has(key)).toBe(true)
      seen.add(key)
    }
    expect(seen.size).toBeGreaterThanOrEqual(3)
  })

  it('gives seeded rooms varied names instead of one shared title', async () => {
    expect(VIRTUAL_ROOM_NAME_TEMPLATES.length).toBeGreaterThanOrEqual(12)
    expect(pickVirtualRoomName(new Set(VIRTUAL_ROOM_NAME_TEMPLATES.slice(0, -1)))).toBe(VIRTUAL_ROOM_NAME_TEMPLATES.at(-1))
    const { store } = setup(3)
    await service!.tick()
    const names = store.allRooms().filter(r => r.virtualRoom).map(r => r.name)
    expect(names).toHaveLength(3)
    expect(new Set(names).size).toBe(3)
    for (const name of names) expect(VIRTUAL_ROOM_NAME_TEMPLATES).toContain(name)
  })

  it('uses randomized ready and move delays within sane bounds', () => {
    for (let i = 0; i < 50; i++) {
      const ready = virtualReadyDelayMs()
      expect(ready).toBeGreaterThanOrEqual(3000); expect(ready).toBeLessThanOrEqual(25000)
      const strong = virtualMoveDelayMs(3000)
      expect(strong).toBeGreaterThanOrEqual(700); expect(strong).toBeLessThanOrEqual(5000)
      const weak = virtualMoveDelayMs(500)
      expect(weak).toBeGreaterThanOrEqual(2500); expect(weak).toBeLessThanOrEqual(14000)
    }
  })
})
