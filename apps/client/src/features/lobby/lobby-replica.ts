import type { LobbyDelta, LobbySnapshot, PublicRoomSummary } from '@multigame/contracts'

export function viewsPublicLobby(pathname: string) {
  return ['/', '/lobby', '/play', '/rooms'].includes(pathname) || pathname.startsWith('/games/')
}

/** A sequence gap requests a fresh snapshot before accepting further deltas. */
export class LobbyReplica {
  private epoch: string | null = null
  private sequence = 0
  private rooms = new Map<string, PublicRoomSummary>()
  private awaitingSnapshot = true

  reset() {
    this.epoch = null; this.sequence = 0; this.rooms.clear(); this.awaitingSnapshot = true
  }

  snapshot(snapshot: LobbySnapshot) {
    if (this.epoch === snapshot.epoch && snapshot.sequence < this.sequence) return false
    this.epoch = snapshot.epoch; this.sequence = snapshot.sequence
    this.rooms = new Map(snapshot.rooms.map(room => [room.code, room]))
    this.awaitingSnapshot = false
    return true
  }

  delta(delta: LobbyDelta): 'applied' | 'ignored' | 'resync' {
    if (this.awaitingSnapshot) return 'ignored'
    if (delta.epoch !== this.epoch || delta.previousSequence !== this.sequence) {
      if (delta.epoch === this.epoch && delta.sequence <= this.sequence) return 'ignored'
      this.awaitingSnapshot = true
      return 'resync'
    }
    for (const code of delta.removed) this.rooms.delete(code)
    for (const room of delta.upsert) this.rooms.set(room.code, room)
    this.sequence = delta.sequence
    return 'applied'
  }

  list() { return [...this.rooms.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }
}
