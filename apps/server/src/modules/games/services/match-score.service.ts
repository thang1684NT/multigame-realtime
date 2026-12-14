import type { ActiveRoom } from '../../rooms/services/room.service.js'

export function updateMatchScore(room: ActiveRoom) {
  if (room.game === 'PICTIONARY') return
  if (room.game === 'UNO') {
    const uno = room.unoState
    if (!uno) return
    const players = uno.order.map((socketId) => ({ socketId, nickname: uno.nicknames[socketId] ?? socketId }))
    if (!room.matchScore || room.matchScore.game !== room.game || room.matchScore.players.length !== players.length ||
        players.some(player => !room.matchScore!.players.some(entry => entry.socketId === player.socketId))) {
      room.matchScore = {
        game: room.game,
        players: players.map(player => ({ socketId: player.socketId, nickname: player.nickname, wins: 0 })),
        draws: 0,
        completed: 0
      }
    }
    const score = room.matchScore
    if (uno.status !== 'FINISHED' || !uno.winnerSocketId || !room.matchId || score.lastMatchId === room.matchId) return
    const player = score.players.find(entry => entry.socketId === uno.winnerSocketId)
    if (!player) return
    player.wins++
    score.completed++
    score.lastMatchId = room.matchId
    return
  }
  const state = room.caroState ?? room.chessState ?? room.xiangqiState
  if (!state) return
  const players = Object.values(state.players)
  if (!room.matchScore || room.matchScore.game !== room.game ||
      players.some(player => !room.matchScore!.players.some(entry => entry.socketId === player.socketId))) {
    room.matchScore = {
      game: room.game,
      players: players.map(player => ({ socketId: player.socketId, nickname: player.nickname, wins: 0 })),
      draws: 0,
      completed: 0
    }
  }
  const score = room.matchScore
  if (!state.winner || !room.matchId || score.lastMatchId === room.matchId) return
  if (state.winner === 'DRAW') score.draws++
  else {
    const winner = (state.players as Record<string, { socketId: string }>)[state.winner]
    const player = score.players.find(entry => entry.socketId === winner.socketId)
    if (player) player.wins++
  }
  score.completed++
  score.lastMatchId = room.matchId
}
