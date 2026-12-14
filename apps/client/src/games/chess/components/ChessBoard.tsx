import { useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { ChessState } from '@multigame/contracts'
import type { Square } from 'chess.js'
import { Modal } from '../../../components/ui/Modal'
import { lobbyClient } from '../../../lib/socket'
import { useChessPosition } from '../hooks/useChessPosition'
import { useChessUiStore } from '../store/chess-ui.store'
import { playTurnSound } from '../../shared/hooks/turn-sound'
import { useBoardNavigation } from '../../shared/hooks/useBoardNavigation'
import { ChessPiece, PIECE_NAMES } from './ChessPiece'
import { useCountdown } from '../../../features/game/hooks/useCountdown'
import { useBoardCosmetics } from '../../../features/cosmetics/hooks/useCosmetics'
import { BoardTexture } from '../../../features/cosmetics/components/BoardTexture'
import { useChessEffects } from '../../../features/cosmetics/runtime/useChessEffects'
import { CaptureEffect, ChessAnnouncements, FinishEffect } from '../../../features/cosmetics/runtime/ChessEffects'
import { useBoardView } from '../../../features/room/context/BoardViewContext'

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
  const { busy, setBusy, setError } = useChessUiStore()
  const {
    cells,
    lastMove,
    checkedKing,
    legal
  } = useChessPosition(state, selected)
  const countdown = useCountdown(state.startsAt)
  const view = useBoardView()
  const cosmetics = useBoardCosmetics()
  const effects = useChessEffects(state, lastMove, cells, cosmetics.effects.duration)
  const pending = useRef<{ signature: string; id: string } | null>(null),
    mounted = useRef(true)
  const side =
    state.players.w.socketId === currentSocketId
      ? 'w'
      : state.players.b.socketId === currentSocketId
        ? 'b'
        : null
  const flipped = side === 'b' || (!side && state.players.b.socketId === view)
  const indices = Array.from({ length: 64 }, (_, i) => (flipped ? 63 - i : i))
  const navigation = useBoardNavigation(8)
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
    if (side === state.turn && !state.winner && !countdown) playTurnSound()
  }, [side, state.turn, state.winner, countdown])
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
    if (!side || state.winner || state.turn !== side || busy || countdown) return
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
    <section className={`panel chess-section chess-modern ${cosmetics.className}`} style={cosmetics.style} aria-label="Ván cờ vua">
      <div className="sr-only" role="status">
        {state.winner
          ? state.winner === 'DRAW'
            ? 'Ván hòa'
            : 'Người thắng: ' + state.players[state.winner].nickname
          : 'Lượt ' + state.players[state.turn].nickname + (state.check ? ' · Chiếu tướng' : '')}
      </div>
      <div className="chess-board-surround">
        <ChessAnnouncements check={state.check && !state.winner} capture={effects.capture} effects={cosmetics.effects} />
        <div className="chess-grid" role="grid" aria-label="Bàn cờ vua 8 nhân 8" onKeyDown={navigation.onKeyDown}>
          {indices.map((index, displayIndex) => {
            const square = 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8)),
              piece = cells[index],
              captured = effects.capture?.square === square ? effects.capture : null
            return (
              <button
                key={square}
                {...navigation.cellProps(displayIndex)}
                aria-description={piece ? `${PIECE_NAMES[piece.toLowerCase()]} ${piece === piece.toUpperCase() ? 'trắng' : 'đen'}` : 'Ô trống'}
                type="button"
                className={`chess-cell ${(Math.floor(index / 8) + (index % 8)) % 2 ? 'dark-square' : 'light-square'} ${selected === square ? 'selected-square' : ''} ${legal.includes(square as Square) ? 'legal-square' : ''} ${lastMove?.from === square ? 'last-from' : ''} ${lastMove?.to === square ? 'last-to' : ''} ${checkedKing === square ? 'king-in-check' : ''} ${piece && piece === piece.toUpperCase() ? 'white-piece' : 'black-piece'}`}
                aria-label={square + (piece ? ' ' + piece : '')}
                aria-pressed={selected === square}
                disabled={!socket || !side || Boolean(state.winner) || busy || state.turn !== side || countdown > 0}
                onClick={() => cell(index)}
              >
                <BoardTexture index={displayIndex} />
                {piece && (
                  <span
                    className={`piece-holder ${lastMove?.to === square ? 'piece-arrived' : ''}`}
                    key={piece + (lastMove?.to === square ? state.moves.length : '')}
                  >
                    <ChessPiece piece={piece} />
                  </span>
                )}
                {captured && (
                  <CaptureEffect event={captured} effects={cosmetics.effects} />
                )}
              </button>
            )
          })}
        </div>
        <FinishEffect event={effects.finish} effects={cosmetics.effects} flipped={flipped} />
      </div>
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
