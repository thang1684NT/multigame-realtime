import { useAppStore } from '../../stores/app.store'
import CaroBoard from './components/CaroBoard'
export default function CaroGame() {
  const { room, socket, connected } = useAppStore()
  if (!room?.caroState) return null
  return (
    <CaroBoard
      socket={connected ? socket : null}
      roomCode={room.code}
      caroState={room.caroState}
      currentSocketId={socket?.id ?? ''}
      isHost={room.hostSocketId === socket?.id}
      allowUndo={room.settings?.mode === 'CASUAL' && room.settings.allowUndo}
    />
  )
}
