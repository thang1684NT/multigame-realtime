import type { Server } from 'socket.io'
import { pictionaryEngine, pictionaryHintStage } from '../game-engines/pictionary/pictionary.engine.js'
import type { LobbyStore } from '../modules/rooms/services/room.service.js'

/**
 * A hint grows with the clock alone, with no player action to carry it to the clients.
 * Call the returned function from a timer: it sends guessers the new state once per letter revealed.
 */
export function createPictionaryHintPublisher(io: Server, store: LobbyStore) {
  let sent = new Map<string, string>()
  return () => {
    const current = new Map<string, string>()
    for (const room of store.allRooms()) {
      const state = room.pictionaryState
      if (room.status !== 'PLAYING' || state?.status !== 'DRAWING') continue
      const stage = pictionaryHintStage(state)
      const stamp = `${state.roundEndsAt}:${stage}`
      current.set(room.code, stamp)
      if (!stage || sent.get(room.code) === stamp) continue
      for (const member of [...room.players, ...(room.spectators ?? [])])
        if (member.socketId !== state.drawerSocketId)
          io.to(member.socketId).emit('pictionary:state', {
            code: room.code,
            state: pictionaryEngine.getPublicState(state, member.socketId)
          })
    }
    sent = current
  }
}
