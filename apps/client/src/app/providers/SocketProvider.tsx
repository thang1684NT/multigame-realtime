import type { ActiveRoom, ChatMessage, DrawStroke, LobbyDelta, LobbySnapshot } from '@multigame/contracts'
import { useEffect, useRef, type PropsWithChildren } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { queryClient } from '../../lib/query-client'
import { createLobbySocket, ensureGuestSession, lobbyClient } from '../../lib/socket'
import { platformApi, type Player } from '../../services/api'
import { useAppStore } from '../../stores/app.store'
import { toast } from '../../stores/feedback.store'
import { useLobbyStore } from '../../features/lobby/stores/lobby.store'
import { LobbyReplica, viewsPublicLobby } from '../../features/lobby/lobby-replica'
import { enterRoom, gameHubPath, returnToOrigin, roomOrigin } from '../../lib/game-navigation'

export function SocketProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate(),
    location = useLocation(),
    currentPath = useRef(location.pathname),
    navigateRef = useRef(navigate),
    onNavigation = useRef<(() => void) | null>(null)
  currentPath.current = location.pathname
  navigateRef.current = navigate
  // The admin area never joins lobbies or rooms: no lobby socket and no guest-session bootstrap there.
  const adminArea = location.pathname === '/admin' || location.pathname.startsWith('/admin/')
  // In the admin area the session comes from GET /api/me (never creates a guest); 401 means "not signed in".
  useEffect(() => {
    if (!adminArea) return
    let cancelled = false
    const set = useAppStore.getState().set
    const load = () =>
      platformApi<Player>('/me')
        .then((account) => !cancelled && set({ account, sessionReady: true }))
        .catch(() => !cancelled && set({ account: null, sessionReady: true }))
    void load()
    const sessionChanged = () => {
      queryClient.clear()
      void load()
    }
    window.addEventListener('session-changed', sessionChanged)
    return () => {
      cancelled = true
      window.removeEventListener('session-changed', sessionChanged)
    }
  }, [adminArea])
  useEffect(() => {
    if (adminArea) return
    const controller = new AbortController(),
      set = useAppStore.getState().set,
      socket = createLobbySocket(controller.signal, connectionError => set({ connectionError, connected: false }))
    let restoringSession = true
    let restoredRoomCode: string | null = null
    const lobby = new LobbyReplica()
    let lobbySubscribed = false
    const subscribeLobby = () => {
      if (!socket.connected || !viewsPublicLobby(currentPath.current)) return
      lobby.reset()
      lobbySubscribed = true
      socket.emit('lobby:subscribe', {})
    }
    const updateSubscription = () => {
      if (!socket.connected) return
      if (viewsPublicLobby(currentPath.current)) { if (!lobbySubscribed) subscribeLobby() }
      else if (lobbySubscribed) {
        lobbySubscribed = false; lobby.reset()
        socket.emit('lobby:unsubscribe', {})
      }
    }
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
      const connection = socket.id
      const previousRoom = useAppStore.getState().room
      void lobbyClient
        .command<ActiveRoom | null>(socket, 'state:sync', {})
        .then((room) => {
          // A late reply must not restore a room left on this or an earlier connection.
          if (!controller.signal.aborted && socket.connected && socket.id === connection &&
              useAppStore.getState().room === previousRoom) setRoom(room)
        })
        .catch(() => {})
    }
    let paused = false
    let interrupted = false
    let retryTimer: number | undefined
    const connected = () => {
      window.clearTimeout(retryTimer)
      set({ connected: true, connectionError: '' })
      lobbySubscribed = false
      updateSubscription()
      sync()
    }
    // Socket.IO retries transport failures itself. An explicit disconnect leaves
    // it inactive, even if it happened before the first session:ready packet.
    const reconnectNow = () => {
      if (paused || controller.signal.aborted || document.visibilityState === 'hidden') return
      if (socket.connected) {
        if (!useAppStore.getState().connected) connected()
      } else if (interrupted && !socket.active && navigator.onLine) socket.connect()
    }
    const retryConnection = () => {
      if (controller.signal.aborted) return
      if (socket.connected) return reconnectNow()
      if (paused || !interrupted) return
      // Give an explicit retry a fresh transport even if the previous attempt stalled.
      socket.disconnect()
      socket.connect()
    }
    onNavigation.current = () => {
      reconnectNow()
      updateSubscription()
    }
    set({ socket, retryConnection, connectionError: '' })
    socket.on('connect', () => {
      interrupted = false
      restoringSession = true
      connected()
    })
    socket.on('disconnect', () => {
      lobbySubscribed = false
      lobby.reset()
      set({ connected: false })
      if (paused) return
      interrupted = true
      window.clearTimeout(retryTimer)
      retryTimer = window.setTimeout(reconnectNow, 750)
    })
    socket.on('connect_error', (error) => {
      if (paused || socket.connected) return
      interrupted = true
      set({ connectionError: error.message, connected: false })
    })
    const reconnectWatchdog = window.setInterval(reconnectNow, 5000)
    window.addEventListener('pageshow', reconnectNow)
    window.addEventListener('focus', reconnectNow)
    window.addEventListener('online', reconnectNow)
    document.addEventListener('visibilitychange', reconnectNow)
    socket.on('session:ready', ({ account, restoredRoomCode: restoredCode }: { account: Player; restoredRoomCode?: string | null }) => {
      restoredRoomCode = restoredCode ?? null
      restoringSession = false
      const previous = useAppStore.getState().account
      if (previous && previous.id !== account.id) {
        queryClient.clear()
        setRoom(null)
      }
      set({ account, sessionReady: true, connected: true, connectionError: '' })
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
      paused = true
      window.clearTimeout(retryTimer)
      set({
        sessionReady: false,
        account: null,
        connected: false,
        connectionError: 'Phiên hết hạn. Vui lòng đăng nhập lại.'
      })
      setRoom(null)
      queryClient.clear()
    })
    socket.on('lobby:snapshot', (snapshot: LobbySnapshot) => {
      if (lobbySubscribed && viewsPublicLobby(currentPath.current) && lobby.snapshot(snapshot)) set({ rooms: lobby.list() })
    })
    socket.on('lobby:delta', (delta: LobbyDelta) => {
      if (!lobbySubscribed || !viewsPublicLobby(currentPath.current)) return
      const result = lobby.delta(delta)
      if (result === 'resync') subscribeLobby()
      else if (result === 'applied') set({ rooms: lobby.list() })
    })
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
    socket.on('room:kicked', (info?: { reason?: unknown; byAdmin?: boolean; closed?: boolean }) => {
      const room = useAppStore.getState().room
      setRoom(null)
      // The reason is plain text from an admin and is only ever rendered as text.
      const reason = typeof info?.reason === 'string' ? info.reason.slice(0, 300) : ''
      toast(
        info?.closed
          ? 'Phòng đã được quản trị viên đóng.' + (reason ? ' Lý do: ' + reason : '')
          : info?.byAdmin
            ? 'Quản trị viên đã mời bạn ra khỏi phòng.' + (reason ? ' Lý do: ' + reason : '')
            : reason || 'Bạn đã rời phòng.',
        info?.byAdmin || info?.closed ? 'error' : 'info'
      )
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
      paused = true
      interrupted = false
      window.clearTimeout(retryTimer)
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
          if (controller.signal.aborted) return
          paused = false
          socket.connect()
        })
        .catch((error) => {
          if (controller.signal.aborted) return
          set({ connected: false, sessionReady: false, account: null, connectionError: error.message })
          toast(error.message, 'error')
        })
    }
    window.addEventListener('session-changed', sessionChanged)
    return () => {
      clearInterval(reconnectWatchdog)
      window.clearTimeout(retryTimer)
      window.removeEventListener('pageshow', reconnectNow)
      window.removeEventListener('focus', reconnectNow)
      window.removeEventListener('online', reconnectNow)
      document.removeEventListener('visibilitychange', reconnectNow)
      controller.abort()
      onNavigation.current = null
      window.removeEventListener('session-changed', sessionChanged)
      socket.removeAllListeners()
      socket.disconnect()
      set({ socket: null, connected: false, retryConnection: null })
    }
  }, [adminArea])
  useEffect(() => { onNavigation.current?.() }, [location.pathname])
  return children
}
