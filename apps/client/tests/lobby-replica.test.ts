import type { LobbyDelta, LobbySnapshot, PublicRoomSummary } from '@multigame/contracts'
import { describe, expect, it } from 'vitest'
import { LobbyReplica, viewsPublicLobby } from '../src/features/lobby/lobby-replica'

const room = (code: string, name = code) => ({ code, name, createdAt: '2026-12-13T00:00:00.000Z' }) as PublicRoomSummary
const snapshot = (rooms: PublicRoomSummary[], sequence = 0, epoch = 'epoch-one'): LobbySnapshot => ({ epoch, sequence, rooms, serverTime: 1 })
const delta = (upsert: PublicRoomSummary[], removed: string[] = [], sequence = 1, epoch = 'epoch-one'): LobbyDelta => ({ epoch, previousSequence: sequence - 1, sequence, upsert, removed, serverTime: 2, coalescedMs: 250 })

describe('Lobby replica', () => {
  it('replaces snapshots, merges unique rooms and removes deleted entries', () => {
    const replica = new LobbyReplica()
    expect(replica.delta(delta([room('a')]))).toBe('ignored')
    replica.snapshot(snapshot([room('a'), room('b')]))
    expect(replica.delta(delta([room('a', 'Updated'), room('c')], ['b']))).toBe('applied')
    expect(replica.list()).toEqual([room('a', 'Updated'), room('c')])
    expect(replica.delta(delta([room('b')]))).toBe('ignored')
    expect(replica.list()).toHaveLength(2)
    replica.snapshot(snapshot([room('c')], 3))
    expect(replica.list()).toEqual([room('c')])
  })

  it('resyncs once after a sequence gap and accepts a new backend epoch on reconnect', () => {
    const replica = new LobbyReplica()
    replica.snapshot(snapshot([room('old')], 5))
    expect(replica.delta(delta([room('missed')], [], 7))).toBe('resync')
    expect(replica.delta(delta([room('missed')], [], 8))).toBe('ignored')
    replica.snapshot(snapshot([], 0, 'epoch-two'))
    expect(replica.delta(delta([room('new')], [], 1, 'epoch-two'))).toBe('applied')
    expect(replica.list()).toEqual([room('new')])
    expect(replica.snapshot(snapshot([room('stale')], 0, 'epoch-two'))).toBe(false)
    replica.reset()
    expect(replica.list()).toEqual([])
    expect(replica.delta(delta([room('new')], [], 2, 'epoch-two'))).toBe('ignored')
  })

  it('only subscribes on pages that display the public room list', () => {
    for (const path of ['/', '/lobby', '/play', '/rooms', '/games/chess', '/games/xiangqi']) expect(viewsPublicLobby(path)).toBe(true)
    for (const path of ['/rooms/ABC123', '/admin', '/admin/rooms', '/wallet', '/profile', '/history']) expect(viewsPublicLobby(path)).toBe(false)
  })
})
