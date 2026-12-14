import type { VirtualClock } from '@multigame/contracts/admin'
import { CASUAL_CLOCKS } from '@multigame/contracts/clocks'

export const virtualPath = '/admin/virtual-rooms'
export const virtualGames = ['CHESS', 'XIANGQI'] as const
export const virtualClocks = Object.keys(CASUAL_CLOCKS) as VirtualClock[]
export const virtualElos = Array.from({ length: 8 }, (_, i) => 1000 + i * 250)
export const clockLabel = (clock: VirtualClock) => `${CASUAL_CLOCKS[clock].label} ${CASUAL_CLOCKS[clock].clock}`
export const stakeLabel = (stake: number) => stake ? `${stake.toLocaleString('vi-VN')} Xu` : 'Luyện tập'
