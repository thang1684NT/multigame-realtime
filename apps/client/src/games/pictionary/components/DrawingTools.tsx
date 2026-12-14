import { Eraser, PaintBucket, Trash2, Undo2 } from 'lucide-react'

/** Ink colours are canvas data sent to the server, not UI theme colours. */
export const INK_COLORS = [
  { color: '#1a2635', label: 'Đen' },
  { color: '#126553', label: 'Xanh lá' },
  { color: '#c0392b', label: 'Đỏ' },
  { color: '#2563eb', label: 'Xanh dương' },
  { color: '#d97706', label: 'Cam' },
  { color: '#8b5a2b', label: 'Nâu' },
  { color: '#7c3aed', label: 'Tím' },
  { color: '#db2777', label: 'Hồng' },
  { color: '#38bdf8', label: 'Xanh trời' },
  { color: '#facc15', label: 'Vàng' }
]
export const ERASER_COLOR = '#ffffff'
/** Brush width on the 640x380 bitmap, and the diameter of the dot that previews it. */
const BRUSHES = [
  { size: 3, dot: 6 },
  { size: 6, dot: 11 },
  { size: 12, dot: 18 }
]

export function DrawingTools({
  color,
  size,
  onColor,
  onSize,
  onUndo,
  onClear,
  canUndo,
  canClear,
  filling,
  onFilling
}: {
  color: string
  size: number
  onColor: (color: string) => void
  onSize: (size: number) => void
  onUndo: () => void
  onClear: () => void
  canUndo: boolean
  canClear: boolean
  filling: boolean
  onFilling: (filling: boolean) => void
}) {
  return (
    <div className="pic-tools" role="toolbar" aria-label="Công cụ vẽ">
      <div className="pic-tool-group">
        {INK_COLORS.map((item) => (
          <button
            key={item.color}
            type="button"
            className="pic-swatch"
            style={{ background: item.color }}
            aria-label={`Màu ${item.label}`}
            aria-pressed={color === item.color}
            title={item.label}
            onClick={() => onColor(item.color)}
          />
        ))}
      </div>
      <div className="pic-tool-group">
        {BRUSHES.map((brush) => (
          <button
            key={brush.size}
            type="button"
            className="pic-tool"
            aria-label={`Cọ ${brush.size}px`}
            aria-pressed={!filling && size === brush.size}
            title={`Cọ ${brush.size}px`}
            onClick={() => {
              onSize(brush.size)
              onFilling(false)
            }}
          >
            <span className="pic-dot" style={{ width: brush.dot, height: brush.dot }} />
          </button>
        ))}
        <button
          type="button"
          className="pic-tool"
          aria-label="Tẩy"
          aria-pressed={color === ERASER_COLOR}
          title="Tẩy"
          onClick={() => onColor(ERASER_COLOR)}
        >
          <Eraser size={20} />
        </button>
        <button
          type="button"
          className="pic-tool"
          aria-label="Tô vùng"
          aria-pressed={filling}
          title="Tô vùng"
          onClick={() => onFilling(!filling)}
        >
          <PaintBucket size={20} />
        </button>
      </div>
      <div className="pic-tool-group pic-tool-actions">
        <button type="button" className="pic-tool" aria-label="Hoàn tác" title="Hoàn tác" disabled={!canUndo} onClick={onUndo}>
          <Undo2 size={20} />
        </button>
        {/* Kept apart from undo: clearing cannot be taken back. */}
        <button type="button" className="pic-tool pic-clear" aria-label="Xóa hết" title="Xóa hết" disabled={!canClear} onClick={onClear}>
          <Trash2 size={20} />
        </button>
      </div>
    </div>
  )
}
