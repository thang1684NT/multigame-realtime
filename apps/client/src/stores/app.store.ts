import type { PublicRoomSummary } from '@multigame/contracts'
import type { Socket } from 'socket.io-client'
import { create } from 'zustand'
import { createAuthSlice, type AuthSlice } from '../features/auth/stores/auth.store'
import { createRoomSlice, type RoomSlice } from '../features/room/stores/room.store'
function storedNickname() {
  try {
    return localStorage.getItem('multigame-nickname') ?? ''
  } catch {
    return ''
  }
}
type AppState = AuthSlice &
  RoomSlice & {
    socket: Socket | null
    retryConnection: (() => void) | null
    connected: boolean
    nickname: string
    rooms: PublicRoomSummary[]
    connectionError: string
    set: (state: Partial<Omit<AppState, 'set' | 'setNickname'>>) => void
    setNickname: (nickname: string) => void
  }
export const useAppStore = create<AppState>((set) => ({
  socket: null,
  retryConnection: null,
  connected: false,
  ...createAuthSlice(),
  ...createRoomSlice(),
  nickname: storedNickname(),
  rooms: [],
  connectionError: '',
  set: (state) => set(state),
  setNickname: (nickname) => {
    try {
      localStorage.setItem('multigame-nickname', nickname)
    } catch {
      /* Optional browser storage. */
    }
    set({ nickname })
  }
}))
