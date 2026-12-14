import { SocketRateLimiter } from './socket-rate-limiter.js'

// Account keys survive socket reconnects; this singleton belongs to the local owner.
export const accountPacketLimiter = new SocketRateLimiter()
export const LOCAL_PACKET_QUOTAS: Readonly<Record<string, readonly [number, number]>> = {
  'meono:action': [12, 1000],
  'caro:move': [20, 1000], 'chess:move': [20, 1000], 'xiangqi:move': [20, 1000],
  'draw:stroke': [60, 2000], 'draw:clear': [6, 10000], 'draw:undo': [30, 10000], 'pictionary:choose': [12, 10000], 'pictionary:gallery': [10, 10000], 'guess:submit': [5, 5000],
  'caro:draw': [6, 10000], 'chess:draw': [6, 10000], 'xiangqi:draw': [6, 10000], 'uno:action': [20, 1000],
  'caro:undo': [6, 10000], 'match:resign': [6, 10000]
}
// Only these events spend global Redis quota. Store failures fail these commands
// closed; move/draw continue with local quota and bounded session validation.
export const REDIS_PACKET_QUOTAS: Readonly<Record<string, readonly [number, number]>> = {
  'room:join': [8, 30], 'room:invite:respond': [8, 30], 'room:invite': [10, 60],
  'room:security': [10, 60], 'chat:send': [10, 10], 'chat:react': [20, 10],
  'room:create': [5, 60], 'room:moderate': [10, 60], 'room:configure': [10, 60],
  'room:bot': [10, 60], 'matchmaking:join': [8, 30]
}
export const REDIS_QUOTA_TIMEOUT_MS = 750
