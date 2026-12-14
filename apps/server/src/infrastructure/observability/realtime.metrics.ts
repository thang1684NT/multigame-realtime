import { monitorEventLoopDelay, performance } from 'node:perf_hooks'
import type { PrismaClient } from '@prisma/client'
import type { Server } from 'socket.io'

const events = new Set(['caro:move', 'chess:move', 'xiangqi:move', 'caro:draw', 'chess:draw', 'xiangqi:draw', 'caro:undo', 'draw:undo', 'pictionary:choose', 'pictionary:gallery', 'match:resign', 'room:create', 'room:join', 'room:leave', 'room:ready', 'room:bot', 'room:configure', 'room:security', 'room:moderate', 'room:invite', 'room:invite:respond', 'game:start', 'state:sync', 'lobby:list', 'lobby:subscribe', 'lobby:unsubscribe', 'lobby:rooms', 'lobby:snapshot', 'lobby:delta', 'room:updated', 'game:state', 'draw:stroke', 'draw:clear', 'guess:submit', 'round:end', 'chat:send', 'chat:history', 'chat:react', 'chat:message', 'pictionary:state', 'session:ready', 'platform:notices'])
events.add('uno:action')
events.add('meono:action')
const games = new Set(['CARO', 'CHESS', 'XIANGQI', 'PICTIONARY', 'UNO', 'MEONO'])
export type MetricLabels = { event?: string; game?: string }
export type MetricName = 'ack_server' | 'packet_middleware' | 'session_lookup' | 'redis_rate_limit' | 'game_rules' | 'snapshot_capture' | 'checkpoint' | 'serialize_send' | 'bot_queue' | 'bot_search' | 'room_queue' | 'db' | 'incoming_events' | 'outgoing_events' | 'outgoing_bytes' | 'incoming_bytes' | 'ack_bytes' | 'db_reads' | 'db_writes' | 'snapshot_bytes' | 'checkpoint_bytes' | 'bot_cancelled' | 'bot_errors' | 'session_cache_hit' | 'session_cache_miss' | 'session_cache_invalidated' | 'scheduler_error'
type Series = { count: number; sum: number; max: number; samples: number[]; cursor: number }
const sampleLimit = 8192
const round = (n: number) => Number(n.toFixed(3))
const eventGame = (event: string) => event.startsWith('meono:') ? 'MEONO' : event.startsWith('caro:') ? 'CARO' : event.startsWith('chess:') ? 'CHESS' : event.startsWith('xiangqi:') ? 'XIANGQI' : event.startsWith('uno:') ? 'UNO' : ['draw:', 'guess:', 'round:', 'pictionary:'].some(prefix => event.startsWith(prefix)) ? 'PICTIONARY' : undefined

/** Bounded per-process instrumentation. Only allowlisted event/game labels survive. */
export class RealtimeMetrics {
  private series = new Map<string, Series>()
  private sampler: ReturnType<typeof setInterval> | undefined
  private loop = monitorEventLoopDelay({ resolution: 10 })
  private startedAt = performance.now()
  private cpu = process.cpuUsage()
  private peakRss = process.memoryUsage().rss
  observe(name: MetricName, value: number, labels: MetricLabels = {}) {
    if (!Number.isFinite(value) || value < 0) return
    const event = labels.event && events.has(labels.event) ? labels.event : 'OTHER'
    const requestedGame = labels.game ?? (labels.event ? eventGame(labels.event) : undefined)
    const game = requestedGame && games.has(requestedGame) ? requestedGame : 'OTHER'
    const key = `${name}|${event}|${game}`
    let item = this.series.get(key)
    if (!item) { item = { count: 0, sum: 0, max: 0, samples: [], cursor: 0 }; this.series.set(key, item) }
    item.count++; item.sum += value; item.max = Math.max(item.max, value)
    if (item.samples.length < sampleLimit) item.samples.push(value)
    else { item.samples[item.cursor] = value; item.cursor = (item.cursor + 1) % sampleLimit }
  }
  count(name: MetricName, value = 1, labels: MetricLabels = {}) { this.observe(name, value, labels) }
  time(name: MetricName, labels: MetricLabels = {}) {
    const start = performance.now()
    return () => this.observe(name, performance.now() - start, labels)
  }
  async measure<T>(name: MetricName, labels: MetricLabels, action: () => Promise<T>): Promise<T> {
    const end = this.time(name, labels)
    try { return await action() } finally { end() }
  }
  measureSync<T>(name: MetricName, labels: MetricLabels, action: () => T): T {
    const end = this.time(name, labels)
    try { return action() } finally { end() }
  }
  startProcessSampling() {
    if (this.sampler) return
    this.loop.enable()
    this.sampler = setInterval(() => { this.peakRss = Math.max(this.peakRss, process.memoryUsage().rss) }, 250)
    this.sampler.unref()
  }
  stopProcessSampling() {
    if (this.sampler) clearInterval(this.sampler)
    this.sampler = undefined
    this.loop.disable()
  }
  reset() {
    this.series.clear(); this.loop.reset(); this.startedAt = performance.now(); this.cpu = process.cpuUsage(); this.peakRss = process.memoryUsage().rss
  }
  snapshot() {
    const elapsedMs = performance.now() - this.startedAt, cpu = process.cpuUsage(this.cpu)
    return {
      elapsedMs: round(elapsedMs),
      process: { cpuMs: round((cpu.user + cpu.system) / 1000), cpuPercentOneCore: round((cpu.user + cpu.system) / (elapsedMs * 10)), rssBytes: process.memoryUsage().rss, peakRssBytes: Math.max(this.peakRss, process.memoryUsage().rss), eventLoopDelayMs: { p50: round(this.loop.percentile(50) / 1e6), p95: round(this.loop.percentile(95) / 1e6), p99: round(this.loop.percentile(99) / 1e6), max: round(this.loop.max / 1e6) }, eventLoopSamplingResolutionMs: 10 },
      percentileWindow: `last ${sampleLimit} observations per series; counts/sums cover full measurement`,
      series: [...this.series].map(([key, item]) => {
        const [name, event, game] = key.split('|'), sorted = [...item.samples].sort((a, b) => a - b)
        const p = (q: number) => round(sorted[Math.max(0, Math.ceil(sorted.length * q) - 1)] ?? 0)
        return { name, event, game, count: item.count, sum: round(item.sum), mean: round(item.sum / item.count), p50: p(.5), p95: p(.95), p99: p(.99), max: round(item.max) }
      }).sort((a, b) => `${a.name}|${a.event}|${a.game}`.localeCompare(`${b.name}|${b.event}|${b.game}`))
    }
  }
}
export const realtimeMetrics = new RealtimeMetrics()

const instrumented = new WeakSet<Server>()
export function installRealtimeMetrics(io: Server) {
  if (instrumented.has(io)) return
  instrumented.add(io)
  io.on('connection', socket => {
    socket.use((packet, next) => {
      const event = String(packet[0]), labels = { event, game: eventGame(event) }, ack = packet.at(-1)
      realtimeMetrics.count('incoming_events', 1, labels)
      realtimeMetrics.count('incoming_bytes', Buffer.byteLength(JSON.stringify(packet.filter(value => typeof value !== 'function'))), labels)
      if (typeof ack === 'function') {
        const end = realtimeMetrics.time('ack_server', labels)
        let completed = false
        packet[packet.length - 1] = (...args: unknown[]) => {
          if (completed) return
          completed = true; end()
          realtimeMetrics.count('ack_bytes', Buffer.byteLength(JSON.stringify(args)), labels)
          ack(...args)
        }
      }
      next()
    })
    socket.onAnyOutgoing((event, ...args: unknown[]) => {
      realtimeMetrics.count('outgoing_events', 1, { event, game: eventGame(event) })
      realtimeMetrics.count('outgoing_bytes', Buffer.byteLength(JSON.stringify([event, ...args.filter(value => typeof value !== 'function')])), { event, game: eventGame(event) })
    })
  })
}

/** No query text, arguments, model IDs, tokens or database URLs are recorded. */
export function instrumentDatabase(prisma: PrismaClient): PrismaClient {
  return prisma.$extends({ query: { $allModels: { async $allOperations({ operation, args, query }) {
    realtimeMetrics.count(/^(create|update|delete|upsert)/.test(operation) ? 'db_writes' : 'db_reads')
    return realtimeMetrics.measure('db', {}, () => query(args))
  } } } }) as unknown as PrismaClient
}
