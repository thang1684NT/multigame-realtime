/** Every engine is configured Threads=1; each process or JS worker consumes one slot. */
export class BotResourceBudget {
  private used = 0
  private peak = 0
  constructor(readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('Bot resource limit must be positive')
  }
  acquire() {
    if (this.used >= this.limit) throw new Error('Bot resource budget exhausted')
    this.used++; this.peak = Math.max(this.peak, this.used)
    let released = false
    return () => { if (!released) { released = true; this.used-- } }
  }
  get stats() { return { active: this.used, peak: this.peak, limit: this.limit } }
}
export function botSetting(name: string, fallback: number, max = 64) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error(`${name} must be 1..${max}`)
  return value
}
export const botResourceBudget = new BotResourceBudget(botSetting('BOT_MAX_WORKERS', 6, 32))
export const botPoolConfig = () => ({
  caro: botSetting('BOT_CARO_WORKERS', 2, 16), stockfish: botSetting('BOT_STOCKFISH_PROCESSES', 2, 16),
  pikafish: botSetting('BOT_PIKAFISH_PROCESSES', 1, 16), abjchess: botSetting('BOT_ABJCHESS_PROCESSES', 1, 16),
  queue: botSetting('BOT_MAX_QUEUE', 64, 1024), queueWaitMs: botSetting('BOT_QUEUE_WAIT_MS', 3000, 60000),
  taskTimeoutMs: botSetting('BOT_TASK_TIMEOUT_MS', 10000, 120000)
})
