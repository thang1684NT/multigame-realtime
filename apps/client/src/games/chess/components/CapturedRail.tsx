import { ChessPiece, PIECE_NAMES } from './ChessPiece'

export function CapturedRail({
  pieces,
  name,
  mine
}: {
  pieces: string[]
  name: string
  mine: boolean
}) {
  return (
    <aside className="captured-rail" aria-label={'Quân ' + name + ' đã ăn'}>
      <header>
        <span>Quân đã ăn</span>
        <strong title={mine ? 'Quân bạn đã ăn' : 'Quân ' + name + ' đã ăn'}>{pieces.length}</strong>
      </header>
      <div className="captured-rail-pieces">
        {pieces.length ? (
          pieces.map((piece, index) => (
            <span
              key={index + piece}
              className={piece === piece.toUpperCase() ? 'captured-ivory' : 'captured-obsidian'}
              aria-label={PIECE_NAMES[piece.toLowerCase()]}
              title={PIECE_NAMES[piece.toLowerCase()]}
            >
              <ChessPiece piece={piece} />
            </span>
          ))
        ) : (
          <span className="captured-rail-empty" aria-label="Chưa ăn quân">
            —
          </span>
        )}
      </div>
    </aside>
  )
}
