import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type Series = { name: string; event: string; game: string; count: number; sum: number; p50: number; p95: number; p99: number }
type Report = { label: string; errors: number; stoppedEarly: boolean; rampMode?: string; config: Record<string, unknown>; server: { series: Series[]; elapsedMs: number; process: { eventLoopDelayMs: { p99: number }; peakRssBytes: number; cpuMs: number } }; client: { series: Series[] } }
const paths = process.argv.slice(2)
if (paths.length !== 2) throw new Error('Usage: npm run test:load:compare -- before.json after.json')
const [before, after] = paths.map(path => JSON.parse(readFileSync(resolve(path), 'utf8')) as Report)
if (before.rampMode !== after.rampMode) throw new Error('Ramp modes differ; do not compare these runs')
const configsMatch = JSON.stringify(before.config) === JSON.stringify(after.config)
const botToggle = process.env.LOAD_COMPARE_BOT_TOGGLE === '1'
const withoutBotRooms = (config: Record<string, unknown>) => Object.fromEntries(Object.entries(config).filter(([key]) => key !== 'botRooms'))
if (!configsMatch && (!botToggle || JSON.stringify(withoutBotRooms(before.config)) !== JSON.stringify(withoutBotRooms(after.config)))) throw new Error('Workload configs differ; rerun with the same LOAD_* settings before comparing (LOAD_COMPARE_BOT_TOGGLE=1 explicitly permits only botRooms change)')
if (before.errors || after.errors || before.stoppedEarly || after.stoppedEarly) throw new Error('Cannot compare failed/early-stopped load runs')
const round = (value: number) => Number(value.toFixed(3))
const row = (metric: string, a: number, b: number) => ({ metric, before: round(a), after: round(b), changePercent: a ? round((b - a) / a * 100) : null })
const rows = []
for (const event of ['caro:move', 'chess:move', 'xiangqi:move', 'draw:stroke']) {
  const a = before.client.series.find(s => s.name === 'ack_server' && s.event === event)
  const b = after.client.series.find(s => s.name === 'ack_server' && s.event === event)
  if (a && b) {
    rows.push(row(`${event} client ACK p95 ms`, a.p95, b.p95), row(`${event} client ACK p99 ms`, a.p99, b.p99))
    rows.push(row(`${event} ACK observations`, a.count, b.count))
  }
}
const sum = (report: Report, name: string, event?: string) => report.server.series.filter(s => s.name === name && (!event || s.event === event)).reduce((total, s) => total + s.sum, 0)
rows.push(row('DB writes', sum(before, 'db_writes'), sum(after, 'db_writes')))
rows.push(row('DB reads', sum(before, 'db_reads'), sum(after, 'db_reads')))
rows.push(row('Snapshot/checkpoint bytes', sum(before, 'snapshot_bytes') + sum(before, 'checkpoint_bytes'), sum(after, 'snapshot_bytes') + sum(after, 'checkpoint_bytes')))
rows.push(row('Lobby outbound payload bytes', ['lobby:rooms', 'lobby:snapshot', 'lobby:delta'].reduce((n, event) => n + sum(before, 'outgoing_bytes', event), 0), ['lobby:rooms', 'lobby:snapshot', 'lobby:delta'].reduce((n, event) => n + sum(after, 'outgoing_bytes', event), 0)))
rows.push(row('Event loop p99 ms', before.server.process.eventLoopDelayMs.p99, after.server.process.eventLoopDelayMs.p99))
rows.push(row('Peak RSS bytes', before.server.process.peakRssBytes, after.server.process.peakRssBytes))
rows.push(row('CPU ms', before.server.process.cpuMs, after.server.process.cpuMs))
console.log(JSON.stringify({ before: before.label, after: after.label, comparison: configsMatch ? 'same configured workload' : 'human workload with bot load toggled', warning: 'Local smoke comparison; compare observation counts and elapsed windows before attributing changes. Payload bytes exclude framing/TLS/compression. No production capacity claim.', rows }, null, 2))
