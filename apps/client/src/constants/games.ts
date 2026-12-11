import type { GameKey } from '@multigame/contracts'
export const GAME_META: Record<
  GameKey,
  { name: string; people: string; art: string; eyebrow: string; minimum: number }
> = {
  CHESS: { name: 'Cờ vua', people: '2 người', art: 'chess', eyebrow: 'ĐẤU TRÍ', minimum: 2 },
  CARO: { name: 'Caro', people: '2 người', art: 'caro', eyebrow: 'NƯỚC ĐI QUYẾT ĐỊNH', minimum: 2 },
  PICTIONARY: {
    name: 'Vẽ đoán chữ',
    people: '3–8 người',
    art: 'pictionary',
    eyebrow: 'VẼ Ý TƯỞNG, ĐOÁN NIỀM VUI',
    minimum: 3
  }
}
