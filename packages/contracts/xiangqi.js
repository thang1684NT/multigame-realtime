export const XIANGQI_VARIANTS = { OPEN: { label: 'Cờ ngửa' }, HIDDEN: { label: 'Cờ úp' } }
export const XIANGQI_CLOCKS = {
  BLITZ: { label: 'Blitz', clock: '3+2', seconds: 180, increment: 2 },
  RAPID: { label: 'Rapid', clock: '10+5', seconds: 600, increment: 5 },
  LONG: { label: 'Long', clock: '20+0', seconds: 1200, increment: 0 }
}
export const XIANGQI_CASUAL_DEFAULT = { timeSeconds: 1200, increment: 0, turnSeconds: 60 }
export const XIANGQI_RANKED = { seconds: 1200, increment: 0, turnSeconds: 60 }
export const XIANGQI_RANKS = [
  { key: 'xq-novice', label: 'Tân Thủ', min: 0, max: 799 },
  { key: 'xq-apprentice', label: 'Tập Sự', min: 800, max: 999 },
  { key: 'xq-expert', label: 'Cao Thủ', min: 1000, max: 1199 },
  { key: 'xq-elite', label: 'Tinh Anh', min: 1200, max: 1399 },
  { key: 'xq-master', label: 'Kiện Tướng', min: 1400, max: 1599 },
  { key: 'xq-grandmaster', label: 'Đại Sư', min: 1600, max: 1799 },
  { key: 'xq-international', label: 'Đặc Cấp Đại Sư', min: 1800, max: 1999 },
  { key: 'xq-sage', label: 'Kỳ Tôn', min: 2000, max: 2199 },
  { key: 'xq-king', label: 'Kỳ Vương', min: 2200, max: null }
]
export function xiangqiRank(rating) {
  return XIANGQI_RANKS.find(rank => rank.max === null || rating <= rank.max) ?? XIANGQI_RANKS[0]
}
export const XIANGQI_PIECE_NAMES = { K: 'Tướng', A: 'Sĩ', B: 'Tượng', N: 'Mã', R: 'Xe', C: 'Pháo', P: 'Tốt' }
export const XIANGQI_GLYPHS = {
  r: { K: '帥', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵' },
  b: { K: '將', A: '士', B: '象', N: '馬', R: '車', C: '砲', P: '卒' }
}
