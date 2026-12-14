import { lazy } from 'react'
import { GAME_META } from '../constants/games'
export const gameRegistry = {
  XIANGQI: { ...GAME_META.XIANGQI, Component: lazy(() => import('./xiangqi')) },
  CARO: { ...GAME_META.CARO, Component: lazy(() => import('./caro')) },
  CHESS: { ...GAME_META.CHESS, Component: lazy(() => import('./chess')) },
  PICTIONARY: { ...GAME_META.PICTIONARY, Component: lazy(() => import('./pictionary')) },
  UNO: { ...GAME_META.UNO, Component: lazy(() => import('./uno')) }
}
export const plannedGames = ['QUIZ'] as const
