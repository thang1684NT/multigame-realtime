export type MeoKind = 'exploding-kitten' | 'defuse' | 'attack' | 'skip' | 'favor' | 'shuffle' | 'see-the-future' | 'nope' | 'cattermelon' | 'tacocat' | 'hairy-potato-cat' | 'beard-cat' | 'rainbow-ralphing-cat'
export const meoCards: Record<MeoKind, [string, string, string?]>
export type MeoAction =
  | { t: 'play'; cards: number[]; target?: number; named?: MeoKind }
  | { t: 'nope'; card: number; id: number }
  | { t: 'draw' }
  | { t: 'defuse' | 'give'; card: number }
  | { t: 'place' | 'pick'; index: number }
export type MeoView = {
  revision: number
  startsAt: number
  deadline: number
  me: number | null
  current: number
  waiting: number | null
  phase: 'turn' | 'window' | 'favor' | 'steal' | 'kitten' | 'place' | 'over'
  window?: { id: number; count: number; target: number | null; named: MeoKind | null; blocked: boolean }
  victim?: number
  winner?: number
  turns: number
  seats: { socketId: string; nickname: string; cards: number; alive: boolean; bot: boolean; place?: number }[]
  hand: { id: number; kind: MeoKind }[]
  deck: number
  kittens: number
  top: MeoKind | null
  peek: MeoKind[]
  log: string[]
  last: string
}
