import { useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { ChessState } from '@multigame/contracts'
import type { Square } from 'chess.js'
import { Modal } from '../../../components/ui/Modal'
import { lobbyClient } from '../../../lib/socket'
import { useChessPosition } from '../hooks/useChessPosition'
import { useChessUiStore } from '../store/chess-ui.store'
import { playTurnSound } from '../../shared/hooks/turn-sound'
import { ChessPiece, PIECE_NAMES } from './ChessPiece'
import { CapturedRail } from './CapturedRail'

export default function ChessBoard({
  socket,
  code,
  state,
  currentSocketId
}: {
  socket: Socket | null
  code: string
  state: ChessState
  currentSocketId: string
  isHost: boolean
}) {
  const [selected, setSelected] = useState(''),
    [promotionMove, setPromotionMove] = useState<{ from: string; to: string } | null>(null)
  const [event, setEvent] = useState<{ text: string; capture?: string; key: string } | null>(null)
  const { busy, setBusy, setError } = useChessUiStore()
  const {
    cells,
    lastMove,
    checkedKing,
    legal,
    captured: capturedArmies
  } = useChessPosition(state, selected)
  const previousPgn = useRef(state.pgn),
    pending = useRef<{ signature: string; id: string } | null>(null),
    mounted = useRef(true)
  const side =
    state.players.w.socketId === currentSocketId
      ? 'w'
      : state.players.b.socketId === currentSocketId
        ? 'b'
        : null
  const indices = Array.from({ length: 64 }, (_, i) => (side === 'b' ? 63 - i : i))
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      setBusy(false)
    }
  }, [setBusy])
  useEffect(() => {
    setSelected('')
    setPromotionMove(null)
  }, [state.fen])
  useEffect(() => {
    if (side === state.turn && !state.winner) playTurnSound()
  }, [side, state.turn, state.winner])
  useEffect(() => {
    if (previousPgn.current === state.pgn) return
    previousPgn.current = state.pgn
    if (!lastMove) {
      setEvent(null)
      return
    }
    const text = state.check
      ? 'CHIẾU TƯỚNG!'
      : lastMove.captured
        ? 'ĂN ' + PIECE_NAMES[lastMove.captured].toLocaleUpperCase('vi') + '!'
        : ''
    if (!text) {
      setEvent(null)
      return
    }
    setEvent({ text, capture: lastMove.captured, key: state.pgn })
    const timer = window.setTimeout(() => setEvent(null), 1300)
    return () => clearTimeout(timer)
  }, [state.pgn, state.check, lastMove])
  async function move(from: string, to: string, promotion = 'q') {
    if (!socket || busy) return
    const signature = JSON.stringify({ code, from, to, promotion, ply: state.moves.length })
    if (pending.current?.signature !== signature)
      pending.current = { signature, id: crypto.randomUUID() }
    setBusy(true)
    setError('')
    try {
      await lobbyClient.command(socket, 'chess:move', {
        code,
        from,
        to,
        promotion,
        clientActionId: pending.current.id
      })
      if (mounted.current) {
        setSelected('')
        setPromotionMove(null)
      }
      pending.current = null
    } catch (error) {
      if (mounted.current)
        setError(error instanceof Error ? error.message : 'Không thực hiện được nước đi.')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  function cell(index: number) {
    if (!side || state.winner || state.turn !== side || busy) return
    const square = 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8)),
      piece = cells[index]
    if (piece && (side === 'w' ? piece === piece.toUpperCase() : piece === piece.toLowerCase())) {
      setSelected(square === selected ? '' : square)
      return
    }
    if (!selected || !legal.includes(square as Square)) return
    const selectedIndex = (8 - Number(selected[1])) * 8 + 'abcdefgh'.indexOf(selected[0])
    if (cells[selectedIndex]?.toLowerCase() === 'p' && (square[1] === '8' || square[1] === '1')) {
      setPromotionMove({ from: selected, to: square })
      return
    }
    void move(selected, square)
  }
  return (
    <section className="panel chess-section chess-modern" aria-label="Ván cờ vua">
      <div className="sr-only" role="status">
        {state.winner
          ? state.winner === 'DRAW'
            ? 'Ván hòa'
            : 'Người thắng: ' + state.players[state.winner].nickname
          : 'Lượt ' + state.players[state.turn].nickname + (state.check ? ' · Chiếu tướng' : '')}
      </div>
      <div className="chess-board-surround">
        <CapturedRail
          pieces={capturedArmies[side === 'b' ? 'w' : 'b']}
          name={state.players[side === 'b' ? 'w' : 'b'].nickname}
          mine={false}
        />
        <div className="chess-grid" role="grid" aria-label="Bàn cờ vua 8 nhân 8">
          {indices.map((index) => {
            const square = 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8)),
              piece = cells[index],
              captured = event?.capture && lastMove?.to === square
            return (
              <button
                key={square}
                type="button"
                className={`chess-cell ${(Math.floor(index / 8) + (index % 8)) % 2 ? 'dark-square' : 'light-square'} ${selected === square ? 'selected-square' : ''} ${legal.includes(square as Square) ? 'legal-square' : ''} ${lastMove?.from === square ? 'last-from' : ''} ${lastMove?.to === square ? 'last-to' : ''} ${checkedKing === square ? 'king-in-check' : ''} ${piece && piece === piece.toUpperCase() ? 'white-piece' : 'black-piece'}`}
                aria-label={square + (piece ? ' ' + piece : '')}
                aria-pressed={selected === square}
                disabled={!socket || !side || Boolean(state.winner) || busy || state.turn !== side}
                onClick={() => cell(index)}
              >
                {piece && (
                  <span
                    className={`piece-holder ${lastMove?.to === square ? 'piece-arrived' : ''}`}
                    key={piece + (lastMove?.to === square ? state.moves.length : '')}
                  >
                    <ChessPiece piece={piece} />
                  </span>
                )}
                {captured && (
                  <span className="capture-burst" key={event.key}>
                    <ChessPiece
                      piece={
                        lastMove!.color === 'w' ? event.capture! : event.capture!.toUpperCase()
                      }
                    />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <CapturedRail
          pieces={capturedArmies[side === 'b' ? 'b' : 'w']}
          name={state.players[side === 'b' ? 'b' : 'w'].nickname}
          mine={Boolean(side)}
        />
      </div>
      {event && (
        <div
          className={`chess-event-announcement ${state.check ? 'check-event' : 'capture-event'}`}
          role="status"
          key={event.key}
        >
          {event.text}
        </div>
      )}
      <Modal
        open={Boolean(promotionMove) && !state.winner}
        title="Phong cấp cho tốt"
        description="Chọn quân bạn muốn đổi thành."
        onClose={() => setPromotionMove(null)}
      >
        <div className="promotion-choices">
          {['q', 'r', 'b', 'n'].map((piece) => (
            <button
              key={piece}
              type="button"
              disabled={busy}
              onClick={() => {
                if (promotionMove) void move(promotionMove.from, promotionMove.to, piece)
              }}
            >
              <ChessPiece piece={side === 'w' ? piece.toUpperCase() : piece} />
              <span>{PIECE_NAMES[piece]}</span>
            </button>
          ))}
        </div>
      </Modal>
    </section>
  )
}
