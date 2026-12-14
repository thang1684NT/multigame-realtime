import type { PrismaClient } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { LobbyStore } from '../../modules/rooms/services/room.service.js'
import { applyStatePatch, RoomRuntime, type StatePatch } from '../../realtime/room-runtime.js'

const baseRoom = { code: 'ABCDEF', version: 1, game: 'CHESS', chessState: null, players: [] }

function fakeStore(rooms: Record<string, unknown> = {}) {
  const committed = new Map<string, unknown>()
  const store = {
    exportRoom: (code: string) => (rooms[code] as never) ?? null,
    commitRoom: (code: string, state: unknown) => { committed.set(code, state) },
    allRooms: () => [],
    getRoom: () => undefined
  }
  return { store: store as unknown as LobbyStore, committed }
}

function fakePrisma(events: Array<{ roomCode: string; sequence: number; delta: StatePatch[]; response?: unknown }>, checkpoints: Array<{ roomCode: string; sequence: number; state: unknown }> = []) {
  const rows = events.map(event => ({ namespace: 'main', actorId: 'actor', actionId: 'a' + event.sequence, fingerprint: 'f',
    event: 'test', serverTime: new Date(0), response: event.response ?? null, ...event }))
  return {
    roomCheckpoint: {
      findMany: async () => checkpoints.map(checkpoint => ({ namespace: 'main', ...checkpoint }))
    },
    roomEvent: {
      findMany: async (args: { where: { roomCode?: { notIn?: string[]; gt?: string | number } | string } }) => {
        const where = args.where.roomCode
        if (!where) return rows
        if (typeof where === 'object' && where.notIn) return rows.filter(row => !where.notIn!.includes(row.roomCode))
        if (typeof where === 'object' && where.gt !== undefined) return rows.filter(row => row.sequence > Number(where.gt))
        return rows.filter(row => row.roomCode === where)
      },
      deleteMany: async () => ({ count: 0 })
    },
    matchRecord: { updateMany: async () => ({ count: 0 }) }
  } as unknown as PrismaClient
}

describe('Room runtime restore resilience', () => {
  it('skips patches whose parent branch no longer exists instead of throwing', () => {
    const restored = applyStatePatch(baseRoom as never, [
      { path: ['chessState', 'version'], value: 4 },
      { path: ['version'], value: 7 }
    ])
    expect(restored).toEqual({ ...baseRoom, version: 7 })
  })

  it('rebuilds a checkpointed room from its remaining deltas', async () => {
    const { store, committed } = fakeStore()
    const prisma = fakePrisma([{ roomCode: 'ABCDEF', sequence: 3, delta: [{ path: ['version'], value: 9 }] }],
      [{ roomCode: 'ABCDEF', sequence: 2, state: baseRoom }])
    const runtime = new RoomRuntime(store, prisma, 'main')
    const sequences = await runtime.restore()
    expect(sequences.get('ABCDEF')).toBe(3)
    expect(committed.get('ABCDEF')).toEqual({ ...baseRoom, version: 9 })
  })

  it('drops a room whose base snapshot is gone instead of crashing the boot', async () => {
    const { store, committed } = fakeStore()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const prisma = fakePrisma([
      { roomCode: 'ORPHAN', sequence: 1, delta: [{ path: ['version'], value: 2 }] },
      { roomCode: 'ORPHAN', sequence: 2, delta: [{ path: ['version'], value: 3 }] }
    ])
    const runtime = new RoomRuntime(store, prisma, 'main')
    await expect(runtime.restore()).resolves.toBeInstanceOf(Map)
    expect(committed.has('ORPHAN')).toBe(false)
    expect(runtime.sequence('ORPHAN')).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('rebuilds a room from a root replacement when the base snapshot is gone', async () => {
    const { store, committed } = fakeStore()
    const prisma = fakePrisma([
      { roomCode: 'FRESH1', sequence: 1, delta: [{ path: [], value: baseRoom }] },
      { roomCode: 'FRESH1', sequence: 2, delta: [{ path: ['version'], value: 5 }] }
    ])
    const runtime = new RoomRuntime(store, prisma, 'main')
    await runtime.restore()
    expect(runtime.sequence('FRESH1')).toBe(2)
    expect(committed.get('FRESH1')).toEqual({ ...baseRoom, version: 5 })
  })
})
