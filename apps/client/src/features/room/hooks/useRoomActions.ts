import type { ActiveRoom, VirtualJoinTerms } from '@multigame/contracts'
import { useNavigate } from 'react-router-dom'
import { useDialogOptional } from '../../../components/ui/DialogProvider'
import { GAME_META } from '../../../constants/games'
import { useAction } from '../../../hooks/useAction'
import { lobbyClient } from '../../../lib/socket'
import { useAppStore } from '../../../stores/app.store'
import { enterRoom, gameHubPath, returnToOrigin, roomOrigin } from '../../../lib/game-navigation'
export function useRoomActions() {
  const navigate = useNavigate(),
    dialog = useDialogOptional(),
    action = useAction()
  const socket = () => {
    const state = useAppStore.getState()
    if (!state.socket || !state.connected || state.socket.connected === false)
      throw new Error('Chưa kết nối máy chủ. Vui lòng thử lại.')
    return state.socket
  }
  const command = <T>(event: string, payload: unknown) =>
    lobbyClient.command<T>(socket(), event, payload)
  const enter = (room: ActiveRoom) => {
    useAppStore.getState().set({ room })
    enterRoom(navigate, room)
  }
  const confirmJoin = async (code: string, spectator?: boolean): Promise<VirtualJoinTerms | false | undefined> => {
    if (spectator) return undefined
    const current = socket(), socketId = current.id
    const terms = await lobbyClient.command<VirtualJoinTerms | null>(current, 'room:join-terms', { code })
    if (terms) {
      const cost = terms.xuStake > 0
        ? `Khi vào phòng, hệ thống sẽ tạm giữ ${terms.xuStake.toLocaleString('vi-VN')} Xu của bạn để đặt cược.`
        : 'Ván này miễn phí, không đặt cược Xu.'
      const message = `Bạn sẽ đấu với AI trong phòng ${GAME_META[terms.game].name} ${code}. ${cost} Bạn muốn tiếp tục?`
      if (!(dialog ? await dialog.confirm(message) : window.confirm(message))) return false
    }
    if (socket() !== current || current.id !== socketId) throw new Error('Kết nối đã thay đổi. Vui lòng vào phòng lại.')
    return terms ?? undefined
  }
  return {
    ...action,
    command,
    enter,
    create: async (input: Parameters<typeof lobbyClient.createRoom>[1]) =>
      enter(await lobbyClient.createRoom(socket(), input)),
    join: async (input: Omit<Parameters<typeof lobbyClient.joinRoom>[1], 'confirmedTerms'>) => {
      const confirmedTerms = await confirmJoin(input.code, input.spectator)
      if (confirmedTerms === false) return false
      enter(await lobbyClient.joinRoom(socket(), { ...input, confirmedTerms }))
      return true
    },
    acceptInvite: async (code: string, input: { inviteId: string; password?: string; spectator: boolean }) => {
      const confirmedTerms = await confirmJoin(code, input.spectator)
      if (confirmedTerms === false) return null
      return command<ActiveRoom>('room:invite:respond', { ...input, action: 'ACCEPT', confirmedTerms })
    },
    leave: async (destination?: string) => {
      const room = useAppStore.getState().room
      const origin = room ? roomOrigin(room.code, gameHubPath(room)) : { path: '/' }
      const currentSocket = socket()
      await lobbyClient.leaveRoom(currentSocket)
      const current = useAppStore.getState()
      if (current.socket !== currentSocket || (current.room && current.room.code !== room?.code)) return
      useAppStore.getState().set({ room: null })
      try { sessionStorage.removeItem('multigame-room-code') } catch { /* Optional storage. */ }
      // An explicit destination (e.g. the game's own lobby) always wins over
      // the remembered origin, which may be the home page.
      if (destination) navigate(destination, { replace: true })
      else returnToOrigin(navigate, origin)
    }
  }
}
