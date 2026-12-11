import type { ActiveRoom } from '@multigame/contracts'
import { useNavigate } from 'react-router-dom'
import { useAction } from '../../../hooks/useAction'
import { lobbyClient } from '../../../lib/socket'
import { useAppStore } from '../../../stores/app.store'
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
    navigate('/rooms/' + room.code)
  }
  return {
    ...action,
    command,
    enter,
    create: async (input: Parameters<typeof lobbyClient.createRoom>[1]) =>
      enter(await lobbyClient.createRoom(socket(), input)),
    join: async (input: Parameters<typeof lobbyClient.joinRoom>[1]) =>
      enter(await lobbyClient.joinRoom(socket(), input)),
    leave: async () => {
      await lobbyClient.leaveRoom(socket())
      useAppStore.getState().set({ room: null })
      navigate('/')
    }
  }
}
