import { useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { useDialog } from '../../../components/ui/DialogProvider'
import { lobbyClient, type CaroGameState, type Stone } from '../../../lib/socket'
import { playTurnSound } from '../../shared/hooks/turn-sound'
import { useBoardNavigation } from '../../shared/hooks/useBoardNavigation'
import { useCountdown } from '../../../features/game/hooks/useCountdown'
import { useBoardView } from '../../../features/room/context/BoardViewContext'
import { useBoardCosmetics } from '../../../features/cosmetics/hooks/useCosmetics'

type CaroBoardProps = {
  socket: Socket | null
  roomCode: string
  caroState: CaroGameState
  currentSocketId: string
  isHost: boolean
  allowUndo?: boolean
}

function isWinningCell(caroState: CaroGameState, row: number, col: number): boolean {
  return Boolean(caroState.winningLine?.some((coord) => coord.row === row && coord.col === col))
}

export default function CaroBoard({
  socket,
  roomCode,
  caroState,
  currentSocketId,
  allowUndo
}: CaroBoardProps) {
  const dialog = useDialog()
  const [moveError, setMoveError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const countdown = useCountdown(caroState.startsAt)
  const view = useBoardView(), cosmetics = useBoardCosmetics()
  const flipped = caroState.players.O.socketId === (view ?? currentSocketId)
  const indices = Array.from({ length: 15 }, (_, index) => flipped ? 14 - index : index)
  const navigation = useBoardNavigation(15, index => Boolean(caroState.board[indices[Math.floor(index / 15)]][indices[index % 15]]))

  let myMark: Stone | null = null
  if (caroState.players.X.socketId === currentSocketId) myMark = 'X'
  else if (caroState.players.O.socketId === currentSocketId) myMark = 'O'

  const isMyTurn = caroState.winner === null && myMark === caroState.currentTurn && !countdown

  useEffect(() => {
    if (isMyTurn) playTurnSound()
  }, [isMyTurn])

  function statusBannerText(): string {
    if (caroState.winner === 'DRAW') {
      return 'Ván cờ hòa! Bàn cờ đã kín 225 ô.'
    }
    if (caroState.winner === 'X' || caroState.winner === 'O') {
      const winnerName = caroState.players[caroState.winner].nickname
      return `Người thắng: ${winnerName} (${caroState.winner})`
    }
    const turnPlayer = caroState.players[caroState.currentTurn].nickname
    return isMyTurn
      ? `Đến lượt bạn đánh (${caroState.currentTurn})`
      : `Đang chờ lượt của ${turnPlayer} (${caroState.currentTurn})`
  }

  async function handleCellClick(row: number, col: number) {
    if (!socket || submitting || countdown) return
    setMoveError('')
    setSubmitting(true)
    try {
      await lobbyClient.playCaroMove(socket, { code: roomCode, row, col })
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : 'Không thể đánh nước này.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className={`panel caro-section ${cosmetics.className}`} style={cosmetics.style} aria-labelledby="caro-heading">
      <div className="list-heading caro-header">
        <div>
          <h2 id="caro-heading">Bàn cờ Caro 15×15</h2>
          <p className="caro-players">
            <span className="stone-x">X: {caroState.players.X.nickname}</span>
            {' · '}
            <span className="stone-o">O: {caroState.players.O.nickname}</span>
          </p>
        </div>
        <div className="caro-status-group">
          <span
            className={caroState.winner ? 'status-pill winner' : 'status-pill online'}
            role="status"
          >
            {statusBannerText()}
          </span>
        </div>
      </div>

      {moveError && (
        <p className="field-error caro-error" role="alert">
          {moveError}
        </p>
      )}
      {myMark && !caroState.winner && (
        <div className="editor-actions">
          {[
            [
              'caro:draw',
              caroState.drawOffer && caroState.drawOffer !== currentSocketId
                ? 'Chấp nhận hòa'
                : 'Đề nghị hòa'
            ],
            ...(allowUndo
              ? [
                  [
                    'caro:undo',
                    caroState.undoOffer && caroState.undoOffer !== currentSocketId
                      ? 'Đồng ý hoàn tác'
                      : caroState.undoOffer
                        ? 'Hủy đề nghị hoàn tác'
                        : 'Đề nghị đi lại'
                  ]
                ]
              : []),
            ['match:resign', 'Đầu hàng']
          ].map(([event, label]) => (
            <button
              key={event}
              type="button"
              className="secondary"
              disabled={submitting || !socket}
              onClick={async () => {
                if (
                  !socket ||
                  (event === 'match:resign' && !(await dialog.confirm('Bạn muốn đầu hàng?')))
                )
                  return
                void lobbyClient
                  .command(socket, event, { code: roomCode })
                  .catch((failure) => setMoveError(String(failure)))
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <details className="board-history">
        <summary>Lịch sử nước đi</summary>
        <ol className="move-history">
          {caroState.history?.map((move, index) => (
            <li key={index}>
              {move.mark}: hàng {move.row + 1}, cột {move.col + 1}
            </li>
          ))}
        </ol>
      </details>

      <div className="caro-board-scroll">
        <div className="caro-grid" role="grid" aria-label="Bàn cờ Caro 15 nhân 15" onKeyDown={navigation.onKeyDown}>
          {indices.map((rowIdx, row) =>
            indices.map((colIdx, col) => {
              const cell = caroState.board[rowIdx][colIdx]
              const winning = isWinningCell(caroState, rowIdx, colIdx)
              const isLast =
                caroState.lastMove?.row === rowIdx && caroState.lastMove?.col === colIdx
              const classNames = ['caro-cell']
              if (cell === 'X') classNames.push('mark-x')
              if (cell === 'O') classNames.push('mark-o')
              if (winning) classNames.push('win-cell')
              else if (isLast) classNames.push('last-cell')

              return (
                <button
                  key={`${rowIdx}-${colIdx}`}
                  {...navigation.cellProps(row * 15 + col)}
                  type="button"
                  className={classNames.join(' ')}
                  aria-label={`Ô hàng ${rowIdx + 1} cột ${colIdx + 1}${cell ? ` (${cell})` : ''}`}
                  disabled={
                    !socket || !isMyTurn || submitting || cell !== null || caroState.winner !== null
                  }
                  onClick={() => void handleCellClick(rowIdx, colIdx)}
                >
                  {cell ?? ''}
                </button>
              )
            })
          )}
        </div>
      </div>
    </section>
  )
}
