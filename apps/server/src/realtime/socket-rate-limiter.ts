export class SocketRateLimiter {
  private readonly hits = new Map<string, number[]>()
  private readonly expires = new Map<string, number>()
  private lastPrune = 0

  consume(socketId: string, event: string, maxRequests: number, windowMs: number): boolean {
    const key = `${socketId}:${event}`
    const now = Date.now()
    if (now - this.lastPrune > 60000) {
      this.lastPrune = now
      for (const [entry, deadline] of this.expires)
        if (deadline <= now) {
          this.expires.delete(entry)
          this.hits.delete(entry)
        }
    }
    if (!this.hits.has(key) && this.hits.size >= 20000) return false
    this.expires.set(key, now + windowMs)
    const cutoff = now - windowMs
    const recent = (this.hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff)
    if (recent.length >= maxRequests) {
      this.hits.set(key, recent)
      return false
    }
    recent.push(now)
    this.hits.set(key, recent)
    return true
  }

  clearSocket(socketId: string) {
    const prefix = `${socketId}:`
    for (const key of this.hits.keys()) {
      if (key.startsWith(prefix)) {
        this.hits.delete(key)
        this.expires.delete(key)
      }
    }
  }
}
