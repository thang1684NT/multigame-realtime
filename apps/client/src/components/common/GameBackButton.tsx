import { ArrowLeft } from 'lucide-react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useLayoutEffect } from 'react'
import { gameHubPath, returnToOrigin, roomOrigin, saveRoomOrigin } from '../../lib/game-navigation'
import { useAppStore } from '../../stores/app.store'
import { useDialogOptional } from '../ui/DialogProvider'
import { useRoomActions } from '../../features/room/hooks/useRoomActions'

type Entry = { path: string; index?: number }
const previousEntries = new Map<string, Entry>()
let previous: { key: string; entry: Entry } | undefined

export function useGameNavigationTrail() {
  const location = useLocation(), type = useNavigationType()
  useLayoutEffect(() => {
    if (previous && previous.key !== location.key) {
      const roomCode = /^\/rooms\/([A-Z0-9]+)$/i.exec(location.pathname)?.[1]
      if (type === 'PUSH' && roomCode) saveRoomOrigin(roomCode.toUpperCase(), previous.entry)
      const origin = type === 'REPLACE' ? previousEntries.get(previous.key) : previous.entry
      if (type !== 'POP' && origin) previousEntries.set(location.key, origin)
    }
    previous = { key: location.key, entry: { path: location.pathname + location.search, index: window.history.state?.idx } }
    if (previousEntries.size > 100) previousEntries.delete(previousEntries.keys().next().value!)
  }, [location.key, location.pathname, location.search, type])
}

export function GameBackButton({ roomCode, label = 'Quay lại' }: { roomCode?: string; label?: string }) {
  const location = useLocation(), navigate = useNavigate(), room = useAppStore(state => state.room),
    socketId = useAppStore(state => state.socket?.id), dialog = useDialogOptional(), action = useRoomActions()
  const fallback = roomCode && room ? gameHubPath(room) : '/'
  const onClick = async () => {
    const origin = roomCode ? roomOrigin(roomCode, fallback) : previousEntries.get(location.key)
    const valid = origin && origin.path !== location.pathname + location.search && (!roomCode || !origin.path.startsWith('/rooms/'))
    const destination = valid ? origin.path : fallback
    const inThisRoom = Boolean(roomCode && room && room.code === roomCode.toUpperCase() && location.pathname.toLowerCase() === '/rooms/' + room.code.toLowerCase())
    const isPlayer = Boolean(room && socketId && room.players.some(player => player.socketId === socketId))
    // During play, Back keeps the seat and socket alive. Leaving the match has its own explicit control.
    const board = room?.caroState ?? room?.chessState ?? room?.xiangqiState
    const activeMatch = (board && !board.winner) || (room?.pictionaryState && room.pictionaryState.status !== 'FINISHED') || (room?.meoState && room.meoState.phase !== 'over')
    if (inThisRoom && isPlayer && !activeMatch) {
      const confirmed = dialog ? await dialog.confirm('Bạn muốn rời phòng chơi?') : window.confirm('Bạn muốn rời phòng chơi?')
      if (!confirmed) return
      await action.run(() => action.leave(destination))
      return
    }
    returnToOrigin(navigate, valid ? origin : { path: fallback })
  }
  return <button type="button" className="game-back-button" aria-label={label} onClick={() => void onClick()}><ArrowLeft size={17} /><span>{label}</span></button>
}
