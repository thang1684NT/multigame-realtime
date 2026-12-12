import type { SkinCategory, SkinRarity } from '@multigame/contracts/cosmetics'

export const CATEGORY_LABELS: Record<SkinCategory, string> = {
  BOARD: 'Bàn cờ', PIECES: 'Quân cờ', MOVE_EFFECT: 'Hiệu ứng nước đi', CAPTURE_EFFECT: 'Hiệu ứng ăn quân',
  SOUND: 'Âm thanh', BOARD_FRAME: 'Khung bàn cờ', PLAYER_FRAME: 'Khung người chơi'
}
export const RARITY_LABELS: Record<SkinRarity, string> = { COMMON: 'Phổ thông', RARE: 'Hiếm', EPIC: 'Sử thi', LEGENDARY: 'Huyền thoại' }
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as SkinCategory[]
export const formatCoins = (value: number) => new Intl.NumberFormat('vi-VN').format(value)
