import { http } from '../lib/axios'
export async function platformApi<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  signal?: AbortSignal
): Promise<T> {
  return (await http.request<T>({ url: path, method, data: body, signal })).data
}

export type Player = {
  xiangqiRatings?: import('@multigame/contracts/xiangqi').XiangqiRating[]
  chessRatings?: import('@multigame/contracts/chess').ChessRating[]
  id: string
  username: string | null
  displayName: string
  avatarUrl?: string
  status?: 'HIDDEN' | 'ONLINE' | 'OFFLINE' | 'IN_GAME'
  isGuest?: boolean
  role?: string
  settings?: {
    sound?: boolean
    notifications?: boolean
    hideOnline?: boolean
    chatFilter?: boolean
  }
  ratings?: Array<{
    game: string
    rating: number
    played: number
    wins: number
    losses: number
    draws: number
  }>
  achievements?: Array<{ key: string }>
}
