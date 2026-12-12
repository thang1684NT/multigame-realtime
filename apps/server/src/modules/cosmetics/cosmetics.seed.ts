import type { PrismaClient, Prisma } from '@prisma/client'

export async function seedCosmetics(prisma: PrismaClient) {
  const background = process.env.SKIN_SAMPLE_BACKGROUND || '/skins/sakura-night.png'
  const boardFrame = process.env.SKIN_SAMPLE_BOARD_FRAME || '/skins/sakura-board-frame.png'
  const playerFrame = process.env.SKIN_SAMPLE_PLAYER_FRAME || '/skins/sakura-player-frame.png'
  const boardTexture = process.env.SKIN_SAMPLE_BOARD_TEXTURE || '/skins/sakura-board-texture.png'
  const common = { collection: 'Sakura Dạ Nguyệt', rarity: 'EPIC', active: true, featured: true, previewImage: background }
  const samples = [
    { slug: 'sakura-night-board', name: 'Bàn cờ Dạ Nguyệt', category: 'BOARD', price: 300, description: 'Mặt đá sương tím khắc rồng chìm, tranh sơn thủy và nền đêm hoa anh đào.', theme: { preset: 'sakura', boardLight: '#e8dbe5', boardDark: '#716279', backgroundImage: background, boardTexture, accent: '#efb8cc' } },
    { slug: 'sakura-night-pieces', name: 'Quân cờ Ngọc Nguyệt', category: 'PIECES', price: 220, description: 'Quân trắng ngà và obsidian, hoàn thiện bằng sắc vàng cổ.', theme: { whiteFill: '#f5e9d5', whiteShade: '#bfa98c', blackFill: '#303040', blackShade: '#14131e' } },
    { slug: 'sakura-night-move', name: 'Nước đi Hoa Lạc', category: 'MOVE_EFFECT', price: 80, description: 'Một vệt hoa nhẹ khi quân cờ hạ xuống ô mới.', theme: { preset: 'sakura', accent: '#efb8cc' } },
    { slug: 'sakura-night-capture', name: 'Ăn quân Anh Đào', category: 'CAPTURE_EFFECT', price: 100, description: 'Cánh hoa tỏa ra quanh quân bị bắt, không che bàn cờ.', theme: { preset: 'sakura', accent: '#f4b9cf' } },
    { slug: 'sakura-night-sound', name: 'Âm thanh Trúc Ngân', category: 'SOUND', price: 60, description: 'Âm gõ trúc mềm cho nước đi, tiếng ngân khi ăn quân.', theme: { sound: 'bamboo' } },
    { slug: 'sakura-night-board-frame', name: 'Khung bàn Kim Chi', category: 'BOARD_FRAME', price: 150, description: 'Viền vàng cổ và góc trang trí lấy cảm hứng từ cành anh đào.', theme: { preset: 'sakura', frame: '#49394d', accent: '#d6b379', frameImage: boardFrame } },
    { slug: 'sakura-night-player-frame', name: 'Khung người chơi Nguyệt Hoa', category: 'PLAYER_FRAME', price: 120, description: 'Khung hồ sơ viền hoa và điểm sáng vàng ấm.', theme: { preset: 'sakura', frame: '#302137', accent: '#dbadce', frameImage: playerFrame } }
  ]
  for (const [index, sample] of samples.entries()) {
    await prisma.skinItem.upsert({
      where: { slug: sample.slug }, update: {},
      create: { ...common, ...sample, sortOrder: index, theme: sample.theme as Prisma.InputJsonValue }
    })
  }
}
