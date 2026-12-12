import type { GameKey } from '@multigame/contracts'

export type GameMeta = {
  name: string
  people: string
  art: string
  eyebrow: string
  minimum: number
  slug: string
  tagline: string
  rules: string[]
}

export const GAME_META: Record<GameKey, GameMeta> = {
  XIANGQI: {
    name: 'Cờ tướng', people: '2 người', art: 'xiangqi', eyebrow: 'SỞ HÀ · HÁN GIỚI', minimum: 2,
    slug: 'xiangqi', tagline: 'Một bàn cờ, vạn thế trận.',
    rules: ['Chọn cờ ngửa hoặc cờ úp trên bàn 9×10 giao điểm.',
      'Bí nước cũng xử thua. Hòa sau 120 nước không ăn quân.',
      'Xếp hạng: 20 phút mỗi bên, tối đa 60 giây mỗi lượt.']
  },
  CHESS: {
    name: 'Cờ vua',
    people: '2 người',
    art: 'chess',
    eyebrow: 'ĐẤU TRÍ',
    minimum: 2,
    slug: 'chess',
    tagline: 'Đấu trí từng nước đi.',
    rules: ['Điều khiển quân cờ theo lượt.', 'Chiếu hết hoặc đối thủ hết giờ để thắng.']
  },
  CARO: {
    name: 'Caro',
    people: '2 người',
    art: 'caro',
    eyebrow: 'NƯỚC ĐI QUYẾT ĐỊNH',
    minimum: 2,
    slug: 'caro',
    tagline: 'Nước đi quyết định.',
    rules: ['Bàn 15×15, ai có 5 quân liên tiếp trước sẽ thắng.', 'Có thể đấu với bot ở chế độ giải trí.']
  },
  PICTIONARY: {
    name: 'Vẽ đoán chữ',
    people: '3–8 người',
    art: 'pictionary',
    eyebrow: 'VẼ Ý TƯỞNG, ĐOÁN NIỀM VUI',
    minimum: 3,
    slug: 'pictionary',
    tagline: 'Vẽ ý tưởng, đoán niềm vui.',
    rules: ['3–8 người, lần lượt vẽ và đoán từ.', 'Mỗi vòng có giới hạn thời gian.']
  }
}
