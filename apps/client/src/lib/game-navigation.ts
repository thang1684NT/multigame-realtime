import type { ActiveRoom } from '@multigame/contracts'
import type { NavigateFunction } from 'react-router-dom'
import { GAME_META } from '../constants/games'

type Origin = { path: string; index?: number }
const origins = new Map<string, Origin>()
const safePath = (path: unknown): path is string => typeof path === 'string' && /^\/(?!\/)/.test(path) && !path.includes('\\') && !path.startsWith('/rooms/')

export function gameHubPath(room: Pick<ActiveRoom, 'game' | 'settings'>) {
  const params = new URLSearchParams()
  if (room.settings?.mode === 'RANKED') params.set('mode', 'ranked')
  if (room.game === 'CHESS' && room.settings?.chessPool && room.settings.chessPool !== 'BLITZ') params.set('pool', room.settings.chessPool)
  if (room.game === 'XIANGQI') params.set('variant', room.settings?.xiangqiVariant ?? 'OPEN')
  return `/games/${GAME_META[room.game].slug}${params.size ? '?' + params : ''}`
}

export function sameGameHub(first: string, second: string) {
  if (!safePath(first) || !safePath(second)) return false
  const a = new URL(first, 'http://navigation.local'), b = new URL(second, 'http://navigation.local')
  return a.pathname.startsWith('/games/') && a.pathname === b.pathname &&
    (a.searchParams.get('mode') ?? 'casual').toLowerCase() === (b.searchParams.get('mode') ?? 'casual').toLowerCase() &&
    (a.searchParams.get('pool') ?? 'BLITZ').toUpperCase() === (b.searchParams.get('pool') ?? 'BLITZ').toUpperCase() &&
    (a.searchParams.get('variant') ?? 'OPEN').toUpperCase() === (b.searchParams.get('variant') ?? 'OPEN').toUpperCase()
}

export function rememberRoomOrigin(code: string) {
  const path = window.location.pathname + window.location.search
  saveRoomOrigin(code, { path, index: window.history.state?.idx })
}

export function saveRoomOrigin(code: string, origin: Origin) {
  if (!safePath(origin.path)) return
  origins.set(code, origin)
  try { sessionStorage.setItem('room-origin:' + code, JSON.stringify(origin)) } catch { /* Optional storage. */ }
}

export function roomOrigin(code: string, fallback: string): Origin {
  let origin = origins.get(code)
  try { origin ??= JSON.parse(sessionStorage.getItem('room-origin:' + code) ?? 'null') as Origin | undefined } catch { /* Optional storage. */ }
  return origin && safePath(origin.path) ? origin : { path: fallback }
}

export function returnToOrigin(navigate: NavigateFunction, origin: Origin) {
  const index = window.history.state?.idx
  if (origin.index !== undefined && index === origin.index + 1) navigate(-1)
  else navigate(origin.path, { replace: true })
}

export function enterRoom(navigate: NavigateFunction, room: ActiveRoom) {
  const target = '/rooms/' + room.code
  if (window.location.pathname === target) return
  rememberRoomOrigin(room.code)
  navigate(target, { replace: window.location.pathname.startsWith('/rooms/') })
}
