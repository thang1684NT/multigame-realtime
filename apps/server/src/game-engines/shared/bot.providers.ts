import { randomInt } from 'node:crypto'
import { caroEngine, type CaroGameState } from '../caro/caro.engine.js'
import { chessPosition, type ChessState } from '../chess/chess.engine.js'

export function caroBot(state: CaroGameState, difficulty: string) {
  if (state.winner) return undefined
  const moves: Array<{ row: number; col: number; score: number }> = []
  const mark = state.currentTurn,
    other = mark === 'X' ? 'O' : 'X'
  for (let row = 0; row < 15; row++)
    for (let col = 0; col < 15; col++) {
      if (state.board[row][col]) continue
      let score = 14 - Math.abs(7 - row) - Math.abs(7 - col)
      const own = caroEngine.onAction(state, state.players[mark].socketId, { row, col })
      if (own.ok && own.state.winner === mark) score += 1_000_000
      if (difficulty !== 'easy') {
        const threat = caroEngine.onAction(
          { ...state, currentTurn: other },
          state.players[other].socketId,
          { row, col }
        )
        if (threat.ok && threat.state.winner === other) score += 500_000
        for (const [dr, dc] of [
          [1, 0],
          [0, 1],
          [1, 1],
          [1, -1]
        ]) {
          for (const side of [mark, other]) {
            let count = 0
            for (const direction of [-1, 1])
              for (let n = 1; n <= 4; n++) {
                if (state.board[row + dr * n * direction]?.[col + dc * n * direction] !== side)
                  break
                count++
              }
            score += (difficulty === 'hard' ? 8 : 4) ** count * (side === mark ? 1.2 : 1)
          }
        }
      }
      moves.push({ row, col, score })
    }
  moves.sort((a, b) => b.score - a.score)
  return difficulty === 'easy' && moves[0]?.score < 500_000
    ? moves[randomInt(Math.min(15, moves.length))]
    : moves[0]
}

export function chessBot(state: ChessState, difficulty: string) {
  if (state.winner) return undefined
  const chess = chessPosition(state),
    moves = chess.moves({ verbose: true })
  if (!moves.length) return undefined
  if (difficulty === 'easy') return moves[randomInt(moves.length)]
  const side = chess.turn(),
    values: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }
  const evaluate = () =>
    chess.isCheckmate()
      ? chess.turn() === side
        ? -100000
        : 100000
      : chess
          .board()
          .flat()
          .reduce(
            (sum, piece) =>
              sum + (piece ? values[piece.type] * (piece.color === side ? 1 : -1) : 0),
            0
          )
  const deadline = Date.now() + 80
  const search = (depth: number, maximizing: boolean): number => {
    if (!depth || chess.isGameOver() || Date.now() > deadline) return evaluate()
    let best = maximizing ? -Infinity : Infinity
    for (const move of chess.moves()) {
      chess.move(move)
      const value = search(depth - 1, !maximizing)
      chess.undo()
      best = maximizing ? Math.max(best, value) : Math.min(best, value)
      if (Date.now() > deadline) break
    }
    return best
  }
  let best = moves[0],
    value = -Infinity
  for (const move of moves) {
    chess.move(move)
    const next = search(difficulty === 'hard' ? 1 : 0, false)
    chess.undo()
    if (next > value) {
      best = move
      value = next
    }
    if (Date.now() > deadline) break
  }
  return best
}
