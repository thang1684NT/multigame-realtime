import { useEffect } from 'react'
import { Flag, Handshake, ShieldAlert, X } from 'lucide-react'
import type { ActiveRoom } from '@multigame/contracts'
import type { Socket } from 'socket.io-client'
import { useDialog } from '../../../components/ui/DialogProvider'
import { Button } from '../../../components/ui/Button'
import { lobbyClient } from '../../../lib/socket'
import { useChessUiStore } from '../store/chess-ui.store'

export function ChessSidebar({
  room,
  socket,
  currentSocketId
}: {
  room: ActiveRoom
  socket: Socket | null
  currentSocketId: string
}) {
  const state = room.chessState!,
    dialog = useDialog()
  const { error, busy, setError, setBusy } = useChessUiStore()
  useEffect(() => {
    setError('')
    setBusy(false)
  }, [room.code, room.matchId, setError, setBusy])
  const mine = Object.values(state.players).some((player) => player.socketId === currentSocketId)
  const act = async (event: string) => {
    if (!socket || busy) return
    setBusy(true)
    setError('')
    try {
      await lobbyClient.command(socket, event, { code: room.code })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không thực hiện được thao tác.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="chess-sidebar-tools" aria-label="Thông tin cờ vua">
      {state.check && !state.winner && (
        <div className="chess-check-notice" role="alert">
          <ShieldAlert size={17} />
          <strong>Chiếu tướng!</strong>
          <span>{state.players[state.turn].nickname} cần bảo vệ vua.</span>
        </div>
      )}
      {mine && !state.winner && (
        <div className="chess-side-actions">
          <Button
            variant="secondary"
            busy={busy}
            disabled={!socket}
            onClick={() => void act('chess:draw')}
          >
            <Handshake size={14} />
            {state.drawOffer && state.drawOffer !== currentSocketId
              ? 'Chấp nhận hòa'
              : 'Đề nghị hòa'}
          </Button>
          <Button
            variant="danger"
            busy={busy}
            disabled={!socket}
            onClick={() =>
              void dialog.confirm('Bạn muốn đầu hàng ván này?').then((confirmed) => {
                if (confirmed) void act('match:resign')
              })
            }
          >
            <Flag size={14} />
            Đầu hàng
          </Button>
        </div>
      )}
      {error && (
        <div className="chess-side-error" role="alert">
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="Đóng thông báo cờ vua"
            onClick={() => setError('')}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </section>
  )
}
