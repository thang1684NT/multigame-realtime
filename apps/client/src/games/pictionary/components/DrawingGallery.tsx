import { useCallback, useEffect, useRef, useState } from 'react'
import type { DrawStroke, PictionaryDrawing } from '@multigame/contracts'
import { EmptyState, ErrorState, Loading } from '../../../components/feedback/Feedback'
import { Modal } from '../../../components/ui/Modal'
import { lobbyClient } from '../../../lib/socket'
import { useAppStore } from '../../../stores/app.store'
import { CANVAS_HEIGHT, CANVAS_WIDTH, paintDrawing } from '../draw'

function Thumbnail({ strokes, label }: { strokes: DrawStroke[]; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) paintDrawing(ctx, strokes)
  }, [strokes])
  return <canvas ref={canvas} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} role="img" aria-label={label} />
}

/** Every drawing of the finished game, fetched when the viewer asks for them. */
export function DrawingGallery({ open, onClose, roomCode }: { open: boolean; onClose: () => void; roomCode: string }) {
  const socket = useAppStore((state) => state.socket)
  const [drawings, setDrawings] = useState<PictionaryDrawing[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!socket) return
    setError('')
    lobbyClient
      .pictionaryDrawings(socket, roomCode)
      .then(setDrawings)
      .catch((failure) => setError(failure instanceof Error ? failure.message : 'Không tải được tranh.'))
  }, [socket, roomCode])
  useEffect(() => {
    if (open) load()
  }, [open, load])

  return (
    <Modal open={open} onClose={onClose} title="Tranh của ván vừa rồi" wide>
      {error ? (
        <ErrorState message={error} retry={load} />
      ) : !drawings ? (
        <Loading label="Đang tải tranh…" />
      ) : drawings.length === 0 ? (
        <EmptyState title="Ván này chưa có bức tranh nào" />
      ) : (
        <ul className="pic-gallery">
          {drawings.map((drawing, index) => (
            <li key={index}>
              <Thumbnail strokes={drawing.strokes} label={`${drawing.drawer} vẽ ${drawing.word}`} />
              <p>
                <strong>{drawing.word}</strong> do {drawing.drawer} vẽ
              </p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
