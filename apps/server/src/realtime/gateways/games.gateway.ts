import { z } from 'zod'
import { caroEngine } from '../../game-engines/caro/caro.engine.js'
import type { GatewayContext } from '../events/gateway-context.js'
import { codeSchema } from '../events/room.schemas.js'
export function registerGamesGateway(context: GatewayContext) {
  const { store, socket, handle, roomFor } = context
  handle(
    'chess:move',
    z.strictObject({
      ...codeSchema.shape,
      clientActionId: z.string().uuid().optional(),
      from: z.string().regex(/^[a-h][1-8]$/),
      to: z.string().regex(/^[a-h][1-8]$/),
      promotion: z.enum(['q', 'r', 'b', 'n']).optional()
    }),
    (input) => {
      roomFor(input.code)
      store.playChess(socket.id, input.code, input.from, input.to, input.promotion)
    }
  )
  handle('match:resign', codeSchema, (input) => {
    const room = roomFor(input.code)
    if (!room.players.some((player) => player.socketId === socket.id))
      throw new Error('Khán giả không được đầu hàng.')
    if (room.chessState && !room.chessState.winner) {
      room.chessState.winner = room.chessState.players.w.socketId === socket.id ? 'b' : 'w'
      room.chessState.reason = 'RESIGN'
    } else if (room.caroState && !room.caroState.winner) {
      room.caroState.winner = room.caroState.players.X.socketId === socket.id ? 'O' : 'X'
      room.finishReason = 'RESIGN'
    } else throw new Error('Không có ván đang chơi.')
  })
  handle('caro:draw', codeSchema, (input) => {
    const room = roomFor(input.code),
      state = room.caroState
    if (
      !state ||
      state.winner ||
      !Object.values(state.players).some((player) => player.socketId === socket.id)
    )
      throw new Error('Không có quyền đề nghị hòa.')
    if (state.drawOffer && state.drawOffer !== socket.id) {
      state.winner = 'DRAW'
      room.finishReason = 'AGREEMENT'
    } else state.drawOffer = socket.id
  })
  handle('caro:undo', codeSchema, (input) => {
    const room = roomFor(input.code),
      state = room.caroState
    if (
      !state ||
      state.winner ||
      !room.settings?.allowUndo ||
      room.settings.mode === 'RANKED' ||
      !room.players.some((player) => player.socketId === socket.id)
    )
      throw new Error('Không cho phép đi lại trong ván này.')
    if (!state.history?.length) throw new Error('Chưa có nước đi để hoàn tác.')
    if (state.undoOffer === socket.id) {
      state.undoOffer = null
      return
    }
    const other = room.players.find((player) => player.socketId !== socket.id)
    if (!state.undoOffer && !other?.isBot) {
      state.undoOffer = socket.id
      return
    }
    const requester = state.undoOffer ?? socket.id
    const mark = state.players.X.socketId === requester ? 'X' : 'O'
    const remove = state.history.at(-1)?.mark === mark ? 1 : 2
    const history = state.history.slice(0, Math.max(0, state.history.length - remove))
    let rebuilt = caroEngine.onStart(state.players)
    for (const move of history) {
      const result = caroEngine.onAction(rebuilt, rebuilt.players[move.mark].socketId, move)
      if (result.ok) rebuilt = result.state
    }
    rebuilt.turnSeconds = state.turnSeconds ?? 30
    rebuilt.turnDeadlineAt = Date.now() + rebuilt.turnSeconds * 1000
    rebuilt.clock = state.clock
    if (rebuilt.clock) rebuilt.clock.lastTick = Date.now()
    room.caroState = rebuilt
    room.actions = room.actions?.slice(0, history.length)
    store.systemMessage(room, 'Hai bên đã đồng ý hoàn tác nước đi.')
  })
  handle('chess:draw', codeSchema, (input) => {
    const room = roomFor(input.code),
      state = room.chessState
    if (
      !state ||
      state.winner ||
      !Object.values(state.players).some((player) => player.socketId === socket.id)
    )
      throw new Error('Không có quyền đề nghị hòa.')
    if (state.drawOffer && state.drawOffer !== socket.id) {
      state.winner = 'DRAW'
      state.reason = 'AGREEMENT'
    } else state.drawOffer = socket.id
  })
}
