import type { SkinCategory, SkinRarity } from '@multigame/contracts/cosmetics'

export const CATEGORY_LABELS: Record<SkinCategory, string> = {
  BOARD: 'Bàn cờ', PIECES: 'Quân cờ', MOVE_EFFECT: 'Hiệu ứng nước đi', CAPTURE_EFFECT: 'Hiệu ứng ăn quân',
  SOUND: 'Âm thanh', BOARD_FRAME: 'Khung bàn cờ', PLAYER_FRAME: 'Khung người chơi',
  XQ_BOARD: 'Bàn cờ tướng', XQ_PIECES: 'Quân cờ tướng', XQ_MOVE_EFFECT: 'Hiệu ứng nước đi tướng',
  XQ_CAPTURE_EFFECT: 'Hiệu ứng ăn quân tướng', XQ_SOUND: 'Âm thanh cờ tướng',
  XQ_BOARD_FRAME: 'Khung bàn tướng', XQ_PLAYER_FRAME: 'Khung người chơi tướng',
  UNO_TABLE: 'Bàn MỘT!', UNO_CARDS: 'Bộ bài MỘT!', UNO_UI: 'Giao diện MỘT!', UNO_SOUND: 'Âm thanh MỘT!'
}
export const RARITY_LABELS: Record<SkinRarity, string> = { COMMON: 'Phổ thông', RARE: 'Hiếm', EPIC: 'Sử thi', LEGENDARY: 'Huyền thoại' }
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as SkinCategory[]
export const formatCoins = (value: number) => new Intl.NumberFormat('vi-VN').format(value)
