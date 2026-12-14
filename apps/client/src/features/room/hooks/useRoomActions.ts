import type { ActiveRoom } from '@multigame/contracts'
import { useNavigate } from 'react-router-dom'
import { useAction } from '../../../hooks/useAction'
import { lobbyClient } from '../../../lib/socket'
import { useAppStore } from '../../../stores/app.store'
import { enterRoom, gameHubPath, returnToOrigin, roomOrigin } from '../../../lib/game-navigation'
export function useRoomActions() {
  const navigate = useNavigate(),
    action = useAction()
  const socket = () => {
    const state = useAppStore.getState()
    if (!state.socket || !state.connected)
      throw new Error('Chưa kết nối máy chủ. Vui lòng thử lại.')
    return state.socket
  }
  const command = <T>(event: string, payload: unknown) =>
    lobbyClient.command<T>(socket(), event, payload)
  const enter = (room: ActiveRoom) => {
    useAppStore.getState().set({ room })
    enterRoom(navigate, room)
  }
  return {
    ...action,
    command,
    enter,
    create: async (input: Parameters<typeof lobbyClient.createRoom>[1]) =>
      enter(await lobbyClient.createRoom(socket(), input)),
    join: async (input: Parameters<typeof lobbyClient.joinRoom>[1]) =>
      enter(await lobbyClient.joinRoom(socket(), input)),
    leave: async (destination?: string) => {
      const room = useAppStore.getState().room
      const origin = room ? roomOrigin(room.code, gameHubPath(room)) : { path: '/' }
      await lobbyClient.leaveRoom(socket())
      useAppStore.getState().set({ room: null })
      // An explicit destination (e.g. the game's own lobby) always wins over
      // the remembered origin, which may be the home page.
      if (destination) navigate(destination, { replace: true })
      else returnToOrigin(navigate, origin)
    }
  }
}
