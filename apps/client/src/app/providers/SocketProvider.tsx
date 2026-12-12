import type { ActiveRoom, ChatMessage, DrawStroke } from '@multigame/contracts'
import { useEffect, useRef, type PropsWithChildren } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { queryClient } from '../../lib/query-client'
import { createLobbySocket, ensureGuestSession, lobbyClient } from '../../lib/socket'
import type { Player } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { toast } from '../../stores/feedback.store'
import { useLobbyStore } from '../../features/lobby/stores/lobby.store'
import { enterRoom, gameHubPath, returnToOrigin, roomOrigin } from '../../lib/game-navigation'

export function SocketProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate(),
    location = useLocation(),
    currentPath = useRef(location.pathname),
    navigateRef = useRef(navigate)
  currentPath.current = location.pathname
  navigateRef.current = navigate
  useEffect(() => {
    const controller = new AbortController(),
      socket = createLobbySocket(controller.signal),
      set = useAppStore.getState().set
    let restoringSession = true
    let restoredRoomCode: string | null = null
    set({ socket })
    const setRoom = (room: ActiveRoom | null) => {
      const current = useAppStore.getState().room
      if (room && current?.code === room.code && (current.version ?? 0) > (room.version ?? 0))
        return
      set({ room })
      if (room) useLobbyStore.getState().setQueue(null)
      try {
        if (room) sessionStorage.setItem('multigame-room-code', room.code)
        else sessionStorage.removeItem('multigame-room-code')
      } catch {
        /* Optional storage. */
      }
    }
    const sync = () => {
      void lobbyClient
        .command<ActiveRoom | null>(socket, 'state:sync', {})
        .then((room) => {
          if (!controller.signal.aborted) setRoom(room)
        })
        .catch(() => {})
    }
    socket.on('connect', () => {
      restoringSession = true
      set({ connected: true, connectionError: '' })
      sync()
    })
    socket.on('disconnect', () => set({ connected: false }))
    socket.on('connect_error', (error) => set({ connectionError: error.message, connected: false }))
    socket.on('session:ready', ({ account, restoredRoomCode: restoredCode }: { account: Player; restoredRoomCode?: string | null }) => {
      restoredRoomCode = restoredCode ?? null
      restoringSession = false
      const previous = useAppStore.getState().account
      if (previous && previous.id !== account.id) {
        queryClient.clear()
        setRoom(null)
      }
      set({ account, sessionReady: true })
      if (!account.isGuest || !useAppStore.getState().nickname)
        useAppStore.getState().setNickname(account.displayName)
      try {
        localStorage.setItem('multigame-preferences', JSON.stringify(account.settings ?? {}))
      } catch {
        /* Optional storage. */
      }
      void queryClient.invalidateQueries({ queryKey: ['me'] })
    })
    socket.on('session:expired', () => {
      set({
        sessionReady: false,
        account: null,
        connected: false,
        connectionError: 'Phiên hết hạn. Vui lòng đăng nhập lại.'
      })
      setRoom(null)
      queryClient.clear()
    })
    socket.on('lobby:rooms', (rooms) => set({ rooms }))
    socket.on('room:updated', (room: ActiveRoom) => {
      const previous = useAppStore.getState().room
      const gap =
        previous?.code === room.code &&
        room.version !== undefined &&
        previous.version !== undefined &&
        room.version > previous.version + 1
      setRoom(room)
      // Reconnecting restores membership while preserving the page the user opened.
      if (
        !restoringSession &&
        room.code !== restoredRoomCode &&
        previous?.code !== room.code &&
        (['/', '/lobby'].includes(currentPath.current) ||
          currentPath.current.startsWith('/games/') ||
          currentPath.current === '/rooms')
      )
        enterRoom(navigateRef.current, room)
      if (gap) sync()
    })
    socket.on('room:kicked', () => {
      const room = useAppStore.getState().room
      setRoom(null)
      toast('Bạn đã rời phòng.', 'info')
      if (currentPath.current.startsWith('/rooms/')) returnToOrigin(navigateRef.current, room ? roomOrigin(room.code, gameHubPath(room)) : { path: '/' })
    })
    socket.on('game:state', ({ code, caroState }) => {
      const room = useAppStore.getState().room
      if (room && room.code === code) set({ room: { ...room, caroState, status: 'PLAYING' } })
    })
    socket.on('pictionary:state', ({ code, state }) => {
      const room = useAppStore.getState().room
      if (room && room.code === code)
        set({ room: { ...room, pictionaryState: state, status: 'PLAYING' } })
    })
    socket.on('draw:stroke', ({ code, stroke }: { code: string; stroke: DrawStroke }) => {
      const room = useAppStore.getState().room
      if (room?.code === code && room.pictionaryState)
        set({
          room: {
            ...room,
            pictionaryState: {
              ...room.pictionaryState,
              strokes: [...room.pictionaryState.strokes, stroke]
            }
          }
        })
    })
    socket.on('draw:clear', ({ code }) => {
      const room = useAppStore.getState().room
      if (room && room.code === code && room.pictionaryState)
        set({ room: { ...room, pictionaryState: { ...room.pictionaryState, strokes: [] } } })
    })
    socket.on('chat:message', (message: ChatMessage) => {
      const room = useAppStore.getState().room
      if (room && !room.messages.some((item) => item.id === message.id))
        set({ room: { ...room, messages: [...room.messages.slice(-199), message] } })
    })
    socket.on('chat:hidden', ({ id }) => {
      const room = useAppStore.getState().room
      if (room)
        set({ room: { ...room, messages: room.messages.filter((message) => message.id !== id) } })
    })
    socket.on('notification:new', () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      void queryClient.invalidateQueries({ queryKey: ['invites'] })
      void queryClient.invalidateQueries({ queryKey: ['friends'] })
      if (useAppStore.getState().account?.settings?.notifications !== false)
        toast('Bạn có thông báo mới.', 'info')
    })
    const sessionChanged = () => {
      socket.disconnect()
      setRoom(null)
      useLobbyStore.getState().setQueue(null)
      try {
        sessionStorage.removeItem('multigame-party-code')
      } catch {
        /* Optional storage. */
      }
      queryClient.clear()
      void ensureGuestSession()
        .then(() => {
          if (!controller.signal.aborted) socket.connect()
        })
        .catch((error) => toast(String(error), 'error'))
    }
    window.addEventListener('session-changed', sessionChanged)
    return () => {
      controller.abort()
      window.removeEventListener('session-changed', sessionChanged)
      socket.removeAllListeners()
      socket.disconnect()
      set({ socket: null, connected: false })
    }
  }, [])
  return children
}
