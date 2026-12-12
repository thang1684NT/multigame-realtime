import { z } from 'zod'
import type { ActiveRoom, LobbyStore } from '../../rooms/services/room.service.js'
import { instanceId, runtimeKey, sharedRedis } from '../../../infrastructure/cache/shared-runtime.js'

/** What the admin area may see of a runtime room: no passwords, answers or game state. */
export function roomSummary(r: ActiveRoom) {
  return {
    code: r.code,
    name: r.name,
    game: r.game,
    mode: r.settings?.mode ?? 'CASUAL',
    status: r.status,
    createdAt: r.createdAt,
    host: r.players.find((p) => p.socketId === r.hostSocketId)?.nickname ?? '—',
    matchId: r.matchId,
    players: r.players.map((p) => ({
      accountId: p.accountId,
      nickname: p.nickname,
      connected: p.connected !== false,
      isBot: Boolean(p.isBot)
    })),
    spectators: r.spectators?.length ?? 0,
    watchers: (r.spectators ?? []).map((p) => ({ accountId: p.accountId, nickname: p.nickname }))
  }
}
export type RoomSummary = ReturnType<typeof roomSummary> & { remote?: boolean }

const ROOMS_PREFIX = () => runtimeKey('admin-rooms')
const ROOMS_TTL_SECONDS = 30
const summarySchema = z.array(
  z.object({
    code: z.string(),
    name: z.string(),
    game: z.string(),
    mode: z.string(),
    status: z.string(),
    createdAt: z.union([z.string(), z.number()]),
    host: z.string(),
    matchId: z.string().nullish(),
    players: z.array(
      z.object({
        accountId: z.string().nullish(),
        nickname: z.string(),
        connected: z.boolean(),
        isBot: z.boolean()
      })
    ),
    spectators: z.number(),
    watchers: z.array(z.object({ accountId: z.string().nullish(), nickname: z.string() })).default([])
  })
)

/** Publishes this process's rooms with a short TTL so other processes' admin views can include them. */
export async function publishRoomRegistry(store: LobbyStore) {
  const redis = sharedRedis()
  if (!redis) return
  await redis.set(ROOMS_PREFIX() + ':' + instanceId, JSON.stringify(store.allRooms().map(roomSummary)), {
    EX: ROOMS_TTL_SECONDS
  })
}

/** Rooms owned by other API processes of the same namespace; empty without Redis. */
export async function remoteRooms(): Promise<RoomSummary[]> {
  const redis = sharedRedis()
  if (!redis) return []
  const keys: string[] = []
  for await (const batch of redis.scanIterator({ MATCH: ROOMS_PREFIX() + ':*', COUNT: 100 }))
    keys.push(...(Array.isArray(batch) ? batch : [batch]))
  const others = keys.filter((k) => !k.endsWith(':' + instanceId))
  if (!others.length) return []
  const values = await redis.mGet(others)
  return values.flatMap((raw) => {
    if (!raw) return []
    try {
      const parsed = summarySchema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data.map((r) => ({ ...r, remote: true }) as RoomSummary) : []
    } catch {
      return []
    }
  })
}
