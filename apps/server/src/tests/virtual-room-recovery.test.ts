import { randomUUID } from 'node:crypto'
import { afterAll, expect, it, vi } from 'vitest'
import { prisma } from '../config/database.config.js'
import { LobbyStore } from '../modules/rooms/services/room.service.js'
import { persistRoomProjection, RoomRuntime } from '../realtime/room-runtime.js'

if (!process.env.DATABASE_URL?.startsWith('file:')) throw new Error('Recovery tests require SQLite')
afterAll(() => prisma.$disconnect())

it('retries a failed finish, sharing the successful write across the move, result tick and checkpoint', async () => {
  const store = new LobbyStore(), runtime = new RoomRuntime(store, prisma, randomUUID())
  const { room } = store.createRoom({ socketId: 'host', nickname: 'Host', name: 'Practice', game: 'CHESS',
    visibility: 'PUBLIC', settings: { botPractice: true } })
  room.virtualRoom = room.virtualBotVsBot = room.players[0].isBot = true
  store.addChessBot(room, 1500).ready = true
  expect(store.startGame({ socketId: room.hostSocketId, code: room.code }).ok).toBe(true)
  room.chessState!.winner = 'w'
  const project = () => persistRoomProjection(prisma, { __runtimeResult: 'room-command-v1', response: null,
    projection: { room: structuredClone(room), abort: false } }, runtime)
  const write = vi.spyOn(prisma.matchRecord, 'upsert').mockRejectedValueOnce(new Error('temporarily offline'))
  try {
    await expect(project()).rejects.toThrow('temporarily offline')
    await Promise.all([project(), project(), runtime.recordVirtualMatch(structuredClone(room))])
    await project()
    expect(write).toHaveBeenCalledTimes(2)
    expect(await prisma.matchRecord.findUnique({ where: { id: room.matchId } })).toMatchObject({ status: 'FINISHED' })
  } finally {
    write.mockRestore()
    await runtime.stop()
    await prisma.matchRecord.deleteMany({ where: { id: room.matchId! } })
  }
})

it('restores across checkpoint batches, retaining newer events and rooms without checkpoints', async () => {
  const namespace = randomUUID(), store = new LobbyStore()
  const runtime = new RoomRuntime(store, prisma, namespace)
  const codes = Array.from({ length: 103 }, (_, i) => String(i).padStart(6, 'A'))
  const event = (roomCode: string, sequence: number, name: string) => ({
    namespace, roomCode, sequence, actorId: 'host', actionId: randomUUID(), fingerprint: 'recovery',
    event: 'virtual:balance', serverTime: new Date(), response: {},
    delta: [{ path: [], value: { code: roomCode, name, game: 'CHESS', players: [], virtualRoom: true } }]
  })
  try {
    await prisma.roomCheckpoint.createMany({ data: codes.map((roomCode, i) => ({
      namespace, roomCode, sequence: i + 1, state: { code: roomCode, name: 'saved', game: 'CHESS', players: [], virtualRoom: true }
    })) })
    await prisma.roomEvent.createMany({ data: [
      ...codes.map((code, i) => event(code, i + 1, 'folded')),
      event(codes[0], 2, 'updated'), event(codes[102], 104, 'updated'), event('NEWONE', 1, 'fresh')
    ] })
    await runtime.restore()
    expect(store.allRooms()).toHaveLength(104)
    expect(store.getRoom(codes[0])?.name).toBe('updated')
    expect(store.getRoom(codes[101])?.name).toBe('saved')
    expect(store.getRoom(codes[102])?.name).toBe('updated')
    expect(store.getRoom('NEWONE')?.name).toBe('fresh')
    expect(await prisma.roomEvent.count({ where: { namespace } })).toBe(3)
  } finally {
    await runtime.stop()
    await prisma.roomEvent.deleteMany({ where: { namespace } })
    await prisma.roomCheckpoint.deleteMany({ where: { namespace } })
  }
})
