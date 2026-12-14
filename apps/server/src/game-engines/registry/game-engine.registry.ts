import { caroActionSchema, chessActionSchema, unoActionSchema } from '@multigame/contracts/schemas'
import { z } from 'zod'
import { caroEngine, type CaroGameState } from '../caro/caro.engine.js'
import { moveChess, startChess, type ChessState } from '../chess/chess.engine.js'
import { pictionaryEngine, type PictionaryGameState } from '../pictionary/pictionary.engine.js'
import { unoBotAction } from '../uno/uno.bot.js'
import { meoAction, meoView, playMeo, startMeo, type MeoGame } from '../meono/meono.engine.js'
import { startUno, unoOnAction, unoPublicState, type UnoGameState } from '../uno/uno.engine.js'
import { caroBot, chessBot } from '../shared/bot.providers.js'

export type { GameDefinition } from '../contracts/game-engine.interface.js'
import type { GameDefinition } from '../contracts/game-engine.interface.js'
const caroAction = caroActionSchema
const chessAction = chessActionSchema
export const caroDefinition = {
  key: 'CARO',
  version: 1,
  configSchema: z.strictObject({ size: z.literal(15) }),
  actionSchema: caroAction,
  botProvider: caroBot,
  validateAction: (state: CaroGameState, actor: string, input: unknown) => {
    const action = caroAction.parse(input)
    const result = caroEngine.onAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return action
  },
  applyAction: (state: CaroGameState, actor: string, action: z.infer<typeof caroAction>) => {
    const result = caroEngine.onAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return result.state
  },
  getOutcome: (state: CaroGameState) => state.winner,
  serializeState: structuredClone,
  visibleStateForPlayer: (state: CaroGameState) => caroEngine.getPublicState(state)
} satisfies GameDefinition<CaroGameState, z.infer<typeof caroAction>, { size: 15 }>
export const chessDefinition = {
  key: 'CHESS',
  version: 1,
  configSchema: z.strictObject({
    seconds: z.number().int(),
    increment: z.number().int().min(0).max(60)
  }),
  actionSchema: chessAction,
  botProvider: chessBot,
  validateAction: (state: ChessState, actor: string, input: unknown) => {
    const action = chessAction.parse(input)
    moveChess(structuredClone(state), actor, action.from, action.to, action.promotion)
    return action
  },
  applyAction: (state: ChessState, actor: string, action: z.infer<typeof chessAction>) =>
    moveChess(structuredClone(state), actor, action.from, action.to, action.promotion),
  getOutcome: (state: ChessState) => state.winner,
  serializeState: structuredClone,
  visibleStateForPlayer: (state: ChessState) => structuredClone(state),
  start: startChess
} satisfies GameDefinition<
  ChessState,
  z.infer<typeof chessAction>,
  { seconds: number; increment: number }
> & { start: typeof startChess }
const guessAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('guess'), text: z.string().trim().min(1).max(120) }),
  z.strictObject({ type: z.literal('clear') }),
  z.strictObject({ type: z.literal('undo') }),
  z.strictObject({ type: z.literal('choose'), word: z.string().min(1).max(60) }),
  z.strictObject({
    type: z.literal('stroke'),
    stroke: z.strictObject({
      id: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
      fill: z.boolean().optional(),
      points: z
        .array(z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }))
        .min(1)
        .max(200),
      color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
      size: z.number().min(1).max(30)
    })
  })
])
export const pictionaryDefinition = {
  key: 'PICTIONARY',
  version: 1,
  configSchema: z.strictObject({ seconds: z.number().int().min(30).max(180) }),
  actionSchema: guessAction,
  validateAction: (state: PictionaryGameState, actor: string, input: unknown) => {
    const action = guessAction.parse(input)
    const result = pictionaryEngine.onAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return action
  },
  applyAction: (state: PictionaryGameState, actor: string, action: z.infer<typeof guessAction>) => {
    const result = pictionaryEngine.onAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return result.state
  },
  getOutcome: pictionaryEngine.getResult,
  serializeState: structuredClone,
  visibleStateForPlayer: pictionaryEngine.getPublicState
} satisfies GameDefinition<PictionaryGameState, z.infer<typeof guessAction>, { seconds: number }>
export const unoDefinition = {
  key: 'UNO',
  version: 1,
  configSchema: z.strictObject({ turnSeconds: z.number().int().min(10).max(300) }),
  actionSchema: unoActionSchema,
  botProvider: (state: UnoGameState, difficulty: string) => {
    const actor = state.order[state.currentIndex]
    return actor ? unoBotAction(state, actor, difficulty) : undefined
  },
  validateAction: (state: UnoGameState, actor: string, input: unknown) => {
    const action = unoActionSchema.parse(input)
    const result = unoOnAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return action
  },
  applyAction: (state: UnoGameState, actor: string, action: z.infer<typeof unoActionSchema>) => {
    const result = unoOnAction(state, actor, action)
    if (!result.ok) throw new Error(result.error)
    return result.state
  },
  getOutcome: (state: UnoGameState) => state.winnerSocketId,
  serializeState: structuredClone,
  visibleStateForPlayer: (state: UnoGameState, actor: string) => unoPublicState(state, actor),
  start: startUno
} satisfies GameDefinition<UnoGameState, z.infer<typeof unoActionSchema>, { turnSeconds: number }> & { start: typeof startUno }

export const meoDefinition = {
  key: 'MEONO', version: 1, actionSchema: meoAction,
  configSchema: z.strictObject({ turnSeconds: z.number().int().min(10).max(300) }),
  validateAction(state, actor, input) {
    const action = meoAction.parse(input)
    playMeo(structuredClone(state), actor, action)
    return action
  },
  applyAction(state, actor, action) {
    const next = structuredClone(state)
    playMeo(next, actor, action)
    return next
  },
  getOutcome: state => state.core.phase.t === 'over' ? state.seats[state.core.phase.winner].socketId : null,
  serializeState: structuredClone, visibleStateForPlayer: meoView, start: startMeo
} satisfies GameDefinition<MeoGame, z.infer<typeof meoAction>, { turnSeconds: number }> & { start: typeof startMeo }

export const gameDefinitions = {
  MEONO: meoDefinition,
  CARO: caroDefinition,
  CHESS: chessDefinition,
  PICTIONARY: pictionaryDefinition,
  UNO: unoDefinition
}

