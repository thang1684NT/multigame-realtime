import { useDialog } from '../../components/ui/DialogProvider'
import { useAppStore } from '../../stores/app.store'
import RoomChat from '../../features/chat/components/RoomChat'
import { RoomPlayers } from '../../features/room/components/RoomPlayers'
import { GuessForm } from './components/GuessForm'
import PictionaryBoard from './components/PictionaryBoard'
import { useBreakSeconds } from './hooks/useBreakSeconds'

export default function PictionaryGame() {
  const { room, socket, connected } = useAppStore()
  const breakSeconds = useBreakSeconds(room?.pictionaryState?.startsAt)
  const dialog = useDialog()
  if (!room?.pictionaryState) return null
  const state = room.pictionaryState
  const me = socket?.id ?? ''
  const live = connected ? socket : null
  // Only players still to guess get the guess box; the drawer and spectators just chat.
  const guesser = state.status === 'DRAWING' && state.drawerSocketId !== me && Boolean(state.scores[me])
  const guessed = state.guessedSocketIds.includes(me)
  return (
    <PictionaryBoard
      socket={live}
      roomCode={room.code}
      state={state}
      currentSocketId={me}
      isHost={room.hostSocketId === socket?.id}
      confirm={(message) => dialog.confirm(message)}
      ranked={room.settings?.mode === 'RANKED'}
      players={<RoomPlayers room={room} />}
      side={
        <div className="surface pic-chat">
          <RoomChat
            socket={live}
            room={room}
            currentSocketId={me}
            title="Đoán và trò chuyện"
            placeholder="Nhắn cho cả phòng"
            composer={
              guesser
                ? (chatForm) => (
                    <>
                      <GuessForm key={state.roundIndex} socket={live} roomCode={room.code} alreadyGuessed={guessed} waiting={breakSeconds > 0} />
                      {guessed && chatForm}
                    </>
                  )
                : undefined
            }
          />
        </div>
      }
    />
  )
}
export type { PictionaryPublicState, DrawStroke } from '@multigame/contracts'
