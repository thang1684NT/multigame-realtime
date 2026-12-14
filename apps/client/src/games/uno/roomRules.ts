import type { ActiveRoom } from '@multigame/contracts'
import { UNO_MIN_PLAYERS, UNO_RANKED_PLAYERS } from '@multigame/contracts/uno'

export function minimumPlayers(room: ActiveRoom) {
  return room.settings?.mode === 'RANKED' ? UNO_RANKED_PLAYERS : UNO_MIN_PLAYERS
}

/** The stake in a finished snapshot applies to the next round. */
export function nextStake(room: ActiveRoom) {
  if (room.players.length !== 2 || room.settings?.mode === 'RANKED' || room.settings?.botPractice) return null
  const amount = room.settings?.xuStake
  return amount && amount > 0 ? `${amount.toLocaleString('vi-VN')} Xu mỗi bên` : null
}

export function startBlocker(room: ActiveRoom) {
  const minimum = minimumPlayers(room)
  if (room.players.length < minimum) return `Cần ít nhất ${minimum} người để bắt đầu.`
  if (room.players.some(player => player.connected === false)) return 'Chờ người chơi kết nối lại.'
  if (room.players.some(player => player.isBot && !player.ready && player.botReadyAt !== undefined)) return 'Bot đang chuẩn bị vào bàn…'
  if (room.settings?.readyRequired || room.settings?.mode === 'RANKED') {
    const waiting = room.players.filter(player => !player.isBot && !player.ready && player.socketId !== room.hostSocketId)
    if (waiting.length) return `Chờ ${waiting.length} người chơi khác sẵn sàng.`
  }
  return null
}

export function leaveWarning(room: ActiveRoom, socketId?: string) {
  const self = room.players.find(player => player.socketId === socketId)
  if (!self) return null
  if (room.unoState?.status === 'PLAYING') return 'Rời ván đang chơi? Ván của bạn có thể bị xử thua.'
  if (room.unoState?.status === 'FINISHED' && (!self.ready || room.matchmakingManaged)) return null
  return 'Rời phòng và hủy ghế của bạn? Bạn sẽ mất chỗ tại bàn này.'
}
