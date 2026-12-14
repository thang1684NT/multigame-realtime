import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { io as connect, type Socket } from 'socket.io-client'
import { Chess } from 'chess.js'
import { legalMoves, parseFen, squareName } from '@multigame/xiangqi-rules'
import { RealtimeMetrics, instrumentDatabase, installRealtimeMetrics, realtimeMetrics } from '../src/infrastructure/observability/realtime.metrics.js'

// This command owns its server, ephemeral port and SQLite file. It deliberately has
// no external URL option, cannot use Supabase, and never connects to Redis.
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../../../.cache/realtime-load/', import.meta.url))
const runId = randomUUID()
mkdirSync(output, { recursive: true })
const databaseFile = `${output}load-${runId}.sqlite`
process.env.LOCAL_TEST_DATABASE = '1'
process.env.DATABASE_URL = 'file:' + databaseFile.replaceAll('\\', '/')
process.env.DIRECT_URL = process.env.DATABASE_URL
process.env.REDIS_URL = ''
process.env.ADMIN_STEP_UP_REQUIRED = '0'
process.env.NODE_ENV = 'test'
const number = (name: string, fallback: number, min: number, max: number) => {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be ${min}..${max}`)
  return Math.floor(value)
}
const config = {
  humanRoomsPerGame: number('LOAD_HUMAN_ROOMS', 1, 1, 50),
  botRooms: number('LOAD_BOT_ROOMS', 2, 0, 50),
  lobbyClients: number('LOAD_LOBBY_CLIENTS', 3, 0, 100),
  pictionaryRooms: number('LOAD_DRAW_ROOMS', 1, 0, 30),
  rounds: number('LOAD_ROUNDS', 12, 2, 120),
  intervalMs: number('LOAD_INTERVAL_MS', 100, 25, 5000),
  rampEvery: number('LOAD_RAMP_EVERY', 3, 1, 120),
  maxErrors: number('LOAD_MAX_ERRORS', 3, 0, 100),
  maxRssMb: number('LOAD_MAX_RSS_MB', 2048, 128, 32768),
  maxLoopLagMs: number('LOAD_MAX_LOOP_LAG_MS', 1000, 50, 10000),
  botDifficulty: process.env.LOAD_BOT_DIFFICULTY === 'hard' ? 'hard' : process.env.LOAD_BOT_DIFFICULTY === 'medium' ? 'medium' : 'easy'
}
// Optional controlled bot-impact experiment: a fixed human/drawing ramp regardless
// of bot room count. Omitted in baseline mode to retain original workload config.
const independentBotRamp = process.env.LOAD_INDEPENDENT_BOT_RAMP === '1'
const label = (process.env.LOAD_LABEL ?? 'local').replace(/[^a-z0-9_-]/gi, '-').slice(0, 40)
execFileSync(process.execPath, [require.resolve('tsx/cli'), 'scripts/setup-test-db.ts'], { cwd: root, env: process.env, stdio: 'pipe' })
const { prisma: rawPrisma } = await import('../src/config/database.config.js')
const prisma = instrumentDatabase(rawPrisma)
await prisma.$connect()
if (!process.env.DATABASE_URL?.startsWith('file:') || process.env.REDIS_URL) throw new Error('Local isolation assertion failed')
await prisma.$queryRaw`SELECT 1`
const { createRealtimeServer } = await import('../src/realtime/socket.server.js')
const { installPlatform } = await import('../src/realtime/socket.registry.js')
const server = createRealtimeServer(prisma)
installRealtimeMetrics(server.io)
const platform = await installPlatform(server.io, server.store, prisma, null, 'load-' + runId)
server.app.get('/__local-load/health', (_request, response) => response.json({ local: true }))
server.httpServer.listen(0, '127.0.0.1')
await once(server.httpServer, 'listening')
const address = server.httpServer.address()
if (!address || typeof address === 'string') throw new Error('No local address')
const url = `http://127.0.0.1:${address.port}`
// The application's 404 is a valid endpoint probe; no data is sent until checked.
const probe = await fetch(url + '/api/rooms')
if (!probe.ok) throw new Error('Owned local HTTP endpoint is unavailable')
const sockets: Socket[] = []
const clientMetrics = new RealtimeMetrics()
type Game = 'CARO' | 'CHESS' | 'XIANGQI' | 'PICTIONARY'
type WorkRoom = { code: string; game: Game; sockets: Socket[]; bot: boolean; cursor: number }
const rooms: WorkRoom[] = []
let errors = 0, stopped = false
const failures: string[] = []
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const stop = () => { stopped = true }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
async function client() {
  const response = await fetch(url + '/api/auth/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!response.ok) throw new Error('Local guest session creation failed')
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('Session cookie missing')
  const socket = connect(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } })
  sockets.push(socket)
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); socket.off('connect', connected); socket.off('connect_error', failed) }
    const connected = () => { cleanup(); resolve() }
    const failed = () => { cleanup(); reject(new Error('Socket connection failed')) }
    const timer = setTimeout(() => { cleanup(); reject(new Error('Socket connection timeout')) }, 10_000)
    socket.once('connect', connected); socket.once('connect_error', failed)
  })
  return socket
}
async function ack(socket: Socket, event: string, payload: unknown = {}, game?: Game) {
  const end = clientMetrics.time('ack_server', { event, game })
  try {
    const result = await socket.timeout(10_000).emitWithAck(event, payload)
    if (!result.ok) throw new Error(`${event}: ${result.code ?? result.error ?? 'request rejected'}`)
    return result
  } finally { end() }
}
async function room(game: Game, bot = false) {
  const members = [await client()]
  const created = await ack(members[0], 'room:create', { nickname: 'Load host', name: 'Local load ' + game, game, visibility: 'PUBLIC', settings: { mode: 'CASUAL', turnSeconds: 30, timeSeconds: 600, readyRequired: false } }, game)
  const code = created.room.code as string
  if (bot) {
    await ack(members[0], 'room:bot', { code, difficulty: config.botDifficulty }, game)
    const opponent = server.store.getRoom(code)?.players.find(player => player.isBot)
    if (!opponent) throw new Error('Bot did not join the local room')
    if (!opponent.ready && opponent.botReadyAt) await pause(Math.max(0, opponent.botReadyAt - Date.now()))
  } else for (let i = 1; i < (game === 'PICTIONARY' ? 3 : 2); i++) {
    const member = await client(); members.push(member)
    await ack(member, 'room:join', { nickname: 'Load player ' + i, code }, game)
  }
  await ack(members[0], 'game:start', { code }, game)
  rooms.push({ code, game, sockets: members, bot, cursor: 0 })
}
async function play(work: WorkRoom) {
  const active = server.store.getRoom(work.code)
  if (!active) return
  let socket: Socket | undefined, payload: Record<string, unknown>, event: string
  if (work.game === 'CARO') {
    const state = active.caroState!
    if (state.winner || Date.now() < (state.startsAt ?? 0)) return
    socket = work.sockets.find(value => value.id === state.players[state.currentTurn].socketId)
    if (!socket) return
    // Deterministic spread keeps the smoke workload legal without forcing wins.
    let cell = -1
    for (let n = 0; n < 225; n++) { const candidate = ((work.cursor++ * 37) % 225); if (!state.board[Math.floor(candidate / 15)][candidate % 15]) { cell = candidate; break } }
    if (cell < 0) return
    event = 'caro:move'; payload = { code: work.code, row: Math.floor(cell / 15), col: cell % 15, clientActionId: randomUUID() }
  } else if (work.game === 'CHESS') {
    const state = active.chessState!
    if (state.winner || Date.now() < (state.startsAt ?? 0)) return
    const moves = new Chess(state.fen).moves({ verbose: true })
    const move = moves[(work.cursor++ * 7) % moves.length]
    if (!move) return
    socket = work.sockets.find(value => value.id === state.players[state.turn].socketId)
    event = 'chess:move'; payload = { code: work.code, from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}), clientActionId: randomUUID() }
  } else if (work.game === 'XIANGQI') {
    const state = active.xiangqiState!
    if (state.winner || Date.now() < state.startsAt) return
    const moves = legalMoves(parseFen(server.store.xiangqiBotPosition(active).fen)), move = moves[(work.cursor++ * 7) % moves.length]
    if (!move) return
    socket = work.sockets.find(value => value.id === state.players[state.turn].socketId)
    event = 'xiangqi:move'; payload = { code: work.code, from: squareName(move.from), to: squareName(move.to), clientActionId: randomUUID() }
  } else {
    const state = active.pictionaryState!
    if (state.status !== 'DRAWING') return
    socket = work.sockets.find(value => value.id === state.drawerSocketId)
    event = 'draw:stroke'; payload = { code: work.code, points: [{ x: .1, y: .2 }, { x: .4, y: .5 }], color: '#123456', size: 4 }
  }
  if (socket) await ack(socket, event, payload, work.game)
}
let report: Record<string, unknown>
try {
  for (let i = 0; i < config.lobbyClients; i++) {
    const socket = await client()
    // Works against both baseline and subscription implementation.
    if (socket.connected) socket.emit('lobby:subscribe', {})
    await socket.timeout(10_000).emitWithAck('lobby:list')
  }
  for (let i = 0; i < config.humanRoomsPerGame; i++) for (const game of ['CARO', 'CHESS', 'XIANGQI'] as const) await room(game)
  for (let i = 0; i < config.botRooms; i++) await room('CARO', true)
  for (let i = 0; i < config.pictionaryRooms; i++) await room('PICTIONARY')
  await platform.capture()
  await pause(3300)
  realtimeMetrics.startProcessSampling(); realtimeMetrics.reset(); clientMetrics.reset()
  const stages: Array<{ round: number; activeRooms: number }> = []
  for (let round = 0; round < config.rounds && !stopped; round++) {
    const active = Math.min(rooms.length, Math.ceil((round + 1) / config.rampEvery) * Math.max(1, Math.ceil(rooms.length / 4)))
    const selected = independentBotRamp ? rooms.filter(work => {
      const group = rooms.filter(other => work.bot ? other.bot : work.game === 'PICTIONARY' ? other.game === 'PICTIONARY' : !other.bot && other.game !== 'PICTIONARY')
      return group.indexOf(work) < Math.ceil(group.length * Math.min(4, Math.ceil((round + 1) / config.rampEvery)) / 4)
    }) : rooms.slice(0, active)
    if (round % config.rampEvery === 0) stages.push({ round, activeRooms: selected.length })
    const results = await Promise.allSettled(selected.map(play))
    for (const result of results) if (result.status === 'rejected') { errors++; failures.push(String(result.reason).slice(0, 200)) }
    const snapshot = realtimeMetrics.snapshot()
    if (errors > config.maxErrors || snapshot.process.rssBytes > config.maxRssMb * 1024 * 1024 || snapshot.process.eventLoopDelayMs.max > config.maxLoopLagMs) { stopped = true; failures.push('Resource/error stop threshold reached') }
    await pause(config.intervalMs)
  }
  await platform.capture()
  // Let coalesced lobby updates and the final bot reply settle within the window.
  await pause(600)
  let commit = 'unknown', dirty = true
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); dirty = !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim() } catch { /* metadata optional */ }
  const sourceDigest = createHash('sha256')
  const hashTree = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(path, entry.name)
      if (entry.isDirectory()) hashTree(full)
      else if (/\.(ts|tsx|js|json|prisma)$/.test(entry.name)) sourceDigest.update(relative(root, full)).update(readFileSync(full))
    }
  }
  hashTree(join(root, 'src'))
  sourceDigest.update(readFileSync(join(root, 'prisma/schema.prisma')))
  sourceDigest.update(readFileSync(join(root, 'scripts/load-local.ts')))
  report = { schemaVersion: 1, label, createdAt: new Date().toISOString(), build: { commit, dirty, sourceSha256: sourceDigest.digest('hex'), node: process.version, platform: process.platform, arch: process.arch }, isolation: { server: 'owned 127.0.0.1 ephemeral port', database: 'unique local SQLite file; deleted after run', redis: 'disabled', clientAndServerSameProcess: true, warning: 'Load generation, rule selection, server and SQLite share this machine/process; client ACK includes local scheduling and database contention. Not production capacity or SLA evidence.' }, config, ...(independentBotRamp ? { rampMode: 'independent-human-bot-drawing' } : {}), stages, stoppedEarly: stopped, errors, failures, server: realtimeMetrics.snapshot(), client: { ...clientMetrics.snapshot(), metricMeaning: 'ack_server series here is client send-to-ACK milliseconds; server ack_server is server middleware-entry-to-ACK milliseconds' } }
} finally {
  realtimeMetrics.stopProcessSampling()
  for (const socket of sockets) socket.disconnect()
  await platform.stop()
  await new Promise<void>(resolve => server.io.close(() => resolve()))
  await rawPrisma.$disconnect()
  process.off('SIGINT', stop); process.off('SIGTERM', stop)
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(databaseFile + suffix, { force: true })
}
const reportPath = `${output}${label}-${new Date().toISOString().replaceAll(':', '-')}.json`
writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ report: reportPath, errors, stoppedEarly: stopped, server: report.server, client: report.client }, null, 2))
if (errors || stopped) process.exitCode = 1
