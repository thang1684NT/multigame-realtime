import { useAppStore } from '../../stores/app.store'
import PictionaryBoard from './components/PictionaryBoard'
export default function PictionaryGame() {
  const { room, socket, connected } = useAppStore()
  if (!room?.pictionaryState) return null
  return (
    <PictionaryBoard
      socket={connected ? socket : null}
      roomCode={room.code}
      state={room.pictionaryState}
      currentSocketId={socket?.id ?? ''}
      isHost={room.hostSocketId === socket?.id}
      ranked={room.settings?.mode === 'RANKED'}
    />
  )
}
