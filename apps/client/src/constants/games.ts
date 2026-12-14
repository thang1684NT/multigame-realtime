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
  MEONO: {
    name: 'Mèo Nổ', people: '2–5 người', art: 'meono', eyebrow: 'MÈO NỔ · ĐEN ĐỎ', minimum: 2,
    slug: 'meo-no', tagline: 'Rút bài, gỡ bom, sống sót!',
    rules: ['Mỗi người nhận 7 lá và 1 Gỡ Bom. Người cuối cùng còn lại sẽ thắng.',
      'Đánh tùy ý từng lá hành động rồi rút 1 lá để kết thúc lượt. Hết bài trên tay vẫn chơi tiếp.',
      'Có 5 giây để đánh Không! Mỗi lần phản đòn lại mở 5 giây mới. Số lần chặn lẻ sẽ hủy hành động.',
      'Ghép 2 mèo cùng loại để bốc mù. Ghép 3 để gọi tên một lá. Nếu đối thủ không có lá đó, bạn mất bộ ba.',
      'Tấn Công cộng dồn số lượt còn nợ. Bỏ Lượt chỉ xóa một lượt.',
      'Hết giờ hệ thống tự rút hoặc chọn giúp. Ba lần liên tiếp bỏ mặc lựa chọn sẽ bị loại.']
  },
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
  },
  UNO: {
    name: 'MỘT!',
    people: '2–6 người',
    art: 'uno',
    eyebrow: 'HÔ MỘT! KỊP THỜI',
    minimum: 2,
    slug: 'mot',
    tagline: 'Hết bài trước, hô MỘT! cho kịp.',
    rules: ['2–6 người, mỗi người 7 lá; đánh lá khớp màu hoặc giá trị với lá trên cùng.',
      'Lá hành động bỏ lượt, đổi chiều, rút 2; lá đặc biệt chọn màu và rút 4.',
      'Còn 1 lá phải hô MỘT! trong 5 giây, quên hô phạt rút 2 lá.',
      'Xếp hạng 4 người: lên bậc từ Tân Thủ đến Vô Song theo điểm tích lũy.']
  }
}
