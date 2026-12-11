import { lazy } from 'react'
import { GAME_META } from '../constants/games'
export const gameRegistry = {
  CARO: { ...GAME_META.CARO, Component: lazy(() => import('./caro')) },
  CHESS: { ...GAME_META.CHESS, Component: lazy(() => import('./chess')) },
  PICTIONARY: { ...GAME_META.PICTIONARY, Component: lazy(() => import('./pictionary')) }
}
export const plannedGames = ['UNO', 'QUIZ'] as const
