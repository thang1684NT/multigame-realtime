import type { PictionaryPublicState } from '@multigame/contracts'

/** Players from first to last; equal scores share a place. */
export function rankPlayers(scores: PictionaryPublicState['scores']) {
  const rows = Object.entries(scores)
    .map(([id, entry]) => ({ id, ...entry }))
    .sort((left, right) => right.score - left.score || left.nickname.localeCompare(right.nickname, 'vi'))
  return rows.map((row) => ({ ...row, rank: 1 + rows.filter((other) => other.score > row.score).length }))
}

export function FinalRanking({
  scores,
  me,
  ready = []
}: {
  scores: PictionaryPublicState['scores']
  me?: string
  /** Ids of those who already pressed ready for the next game. */
  ready?: string[]
}) {
  return (
    <ol className="pic-ranking" aria-label="Bảng xếp hạng ván này">
      {rankPlayers(scores).map((row) => (
        <li key={row.id} className={[row.rank === 1 ? 'first' : '', row.id === me ? 'me' : ''].join(' ').trim() || undefined}>
          <span className="pic-rank">{row.rank}</span>
          <span className="pic-rank-name">{row.nickname}</span>
          <span className="pic-rank-ready">{ready.includes(row.id) ? 'Sẵn sàng' : ''}</span>
          <b>{row.score} điểm</b>
        </li>
      ))}
    </ol>
  )
}
