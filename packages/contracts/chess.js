export const CHESS_POOLS = {
  BLITZ: { label: 'Blitz', clock: '3+2', seconds: 180, increment: 2, turnSeconds: 0 },
  RAPID: { label: 'Rapid', clock: '10+5', seconds: 600, increment: 5, turnSeconds: 0 },
  LONG: { label: 'Long', clock: '20+0', seconds: 1200, increment: 0, turnSeconds: 60 }
}
export { CASUAL_CLOCK_DEFAULT as CHESS_CASUAL_DEFAULT } from './clocks.js'

export const CHESS_RANKS = [
  { key: 'bronze', name: 'Bronze', label: 'Đồng', min: 0, max: 799 },
  { key: 'silver', name: 'Silver', label: 'Bạc', min: 800, max: 999 },
  { key: 'gold', name: 'Gold', label: 'Vàng', min: 1000, max: 1199 },
  { key: 'platinum', name: 'Platinum', label: 'Bạch kim', min: 1200, max: 1399 },
  { key: 'diamond', name: 'Diamond', label: 'Kim cương', min: 1400, max: 1599 },
  { key: 'master', name: 'Master', label: 'Cao thủ', min: 1600, max: 1799 },
  { key: 'grandmaster', name: 'Grandmaster', label: 'Đại kiện tướng', min: 1800, max: 2199 },
  { key: 'elite', name: 'Elite', label: 'Tinh anh', min: 2200, max: null }
]

export function chessRank(rating) {
  return CHESS_RANKS.find(rank => rank.max === null || rating <= rank.max) ?? CHESS_RANKS[0]
}
