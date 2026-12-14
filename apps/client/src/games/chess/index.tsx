import { useAppStore } from '../../stores/app.store'
import ChessBoard from './components/ChessBoard'
export default function ChessGame() {
  const { room, socket, connected } = useAppStore()
  if (!room?.chessState) return null
  return (
    <ChessBoard
      socket={connected ? socket : null}
      code={room.code}
      state={room.chessState}
      currentSocketId={socket?.id ?? ''}
      isHost={room.hostSocketId === socket?.id}
    />
  )
}
