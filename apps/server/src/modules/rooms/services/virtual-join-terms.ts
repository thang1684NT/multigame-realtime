import type { VirtualJoinTerms } from '@multigame/contracts'
import { XU_DEFAULT_STAKE } from '../../xu/xu.constants.js'
import { xuStakeApplicable, type ActiveRoom } from './room.service.js'

export function virtualJoinTerms(room?: ActiveRoom): VirtualJoinTerms | null {
  if (!room?.virtualRoom || !room.id) return null
  const botPractice = Boolean(room.settings?.botPractice)
  return {
    virtualRoom: true,
    roomId: room.id,
    game: room.game,
    botPractice,
    xuStake: xuStakeApplicable(room.game, room.settings?.mode, botPractice)
      ? room.settings?.xuStake ?? XU_DEFAULT_STAKE : 0
  }
}

/** Compare only the disclosed terms. Spectator activity can change room.version independently. */
export function virtualJoinError(room: ActiveRoom | undefined, confirmed?: VirtualJoinTerms) {
  if (!room?.virtualRoom && !confirmed) return
  if (!confirmed) return 'Hãy xác nhận đấu với AI và mức cược Xu trước khi vào phòng.'
  const current = virtualJoinTerms(room)
  if (!current || !confirmed.virtualRoom || current.roomId !== confirmed.roomId || current.game !== confirmed.game ||
      current.botPractice !== confirmed.botPractice || current.xuStake !== confirmed.xuStake)
    return 'Điều kiện đấu với AI đã thay đổi. Vui lòng kiểm tra và xác nhận lại.'
}
