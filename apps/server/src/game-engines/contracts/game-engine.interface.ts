import type { z } from 'zod'
export interface GameDefinition<State, Action, Config> {
  key: string
  version: number
  configSchema: z.ZodType<Config>
  actionSchema: z.ZodType<Action>
  validateAction: (state: State, actor: string, action: unknown) => Action
  applyAction: (state: State, actor: string, action: Action) => State
  getOutcome: (state: State) => unknown
  serializeState: (state: State) => unknown
  visibleStateForPlayer: (state: State, actor: string) => unknown
  botProvider?: (state: State, difficulty: string) => unknown
}

