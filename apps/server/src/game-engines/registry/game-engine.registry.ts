import { caroActionSchema, chessActionSchema } from '@multigame/contracts/schemas'
import { z } from 'zod'
import { caroEngine, type CaroGameState } from '../caro/caro.engine.js'
import { moveChess, startChess, type ChessState } from '../chess/chess.engine.js'
import { pictionaryEngine, type PictionaryGameState } from '../pictionary/pictionary.engine.js'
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
export const gameDefinitions = {
  CARO: caroDefinition,
  CHESS: chessDefinition,
  PICTIONARY: pictionaryDefinition
}

