import type { PrismaClient, Prisma } from '@prisma/client'

export async function seedCosmetics(prisma: PrismaClient) {
  const background = process.env.SKIN_SAMPLE_BACKGROUND || '/skins/sakura-night.png'
  const boardFrame = process.env.SKIN_SAMPLE_BOARD_FRAME || '/skins/sakura-board-frame.png'
  const playerFrame = process.env.SKIN_SAMPLE_PLAYER_FRAME || '/skins/sakura-player-frame.png'
  const boardTexture = process.env.SKIN_SAMPLE_BOARD_TEXTURE || '/skins/sakura-board-texture.png'
  const common = { collection: 'Sakura Dạ Nguyệt', rarity: 'EPIC', active: true, featured: true, previewImage: background, game: 'CHESS', sellIndividually: false }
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
      where: { slug: sample.slug },
      // Bundle art lives in the repo, so refresh presentation fields on every
      // boot. Price/active/featured stay admin-editable in the database.
      update: {
        name: sample.name, category: sample.category, description: sample.description, game: 'CHESS', sellIndividually: false,
        previewImage: (sample as { previewImage?: string }).previewImage,
        theme: sample.theme as Prisma.InputJsonValue
      },
      create: { ...common, ...sample, sortOrder: index, theme: sample.theme as Prisma.InputJsonValue }
    })
  }

  const ink = '/skins/thuy-mac'
  const art = (name: string) => `${ink}/pieces/${name}.png`
  const xqCommon = { collection: 'Thủy Mặc Cờ Tướng', rarity: 'LEGENDARY', active: true, featured: true, previewImage: `${ink}/shop/shop-cover.webp`, game: 'XIANGQI', sellIndividually: false }
  const xiangqi = [
    {
      slug: 'thuy-mac-xq-board', name: 'Bàn cờ Thủy Mặc', category: 'XQ_BOARD', price: 350,
      description: 'Mặt giấy dầm mực với lưới bút lông, sông楚河漢界 và nền trúc sương núi xa.',
      theme: { preset: 'thuy-mac', boardImage: `${ink}/board/board-surface.webp`, gridImage: `${ink}/board/board-surface-grid.webp`, backgroundImage: `${ink}/background/page-background.webp`, accent: '#b23a2a' }
    },
    {
      slug: 'thuy-mac-xq-pieces', name: 'Quân cờ Thủy Mặc', category: 'XQ_PIECES', price: 280,
      description: 'Bộ 16 quân vẽ tay: đỏ chu sa trên đĩa giấy, đen mực tàu, quân úp vòng ensō.',
      previewImage: `${ink}/shop/pieces-preview.png`,
      theme: {
        preset: 'thuy-mac',
        pieces: {
          red: { K: art('red-K'), A: art('red-A'), B: art('red-B'), N: art('red-N'), R: art('red-R'), C: art('red-C'), P: art('red-P'), HIDDEN: art('red-HIDDEN') },
          black: { K: art('black-K'), A: art('black-A'), B: art('black-B'), N: art('black-N'), R: art('black-R'), C: art('black-C'), P: art('black-P'), HIDDEN: art('black-HIDDEN') }
        }
      }
    },
    {
      slug: 'thuy-mac-xq-move', name: 'Nước đi Mực Lan', category: 'XQ_MOVE_EFFECT', price: 90,
      description: 'Vòng mực loang và một nét chu sa khi quân hạ xuống giao điểm.',
      previewImage: `${ink}/shop/composite-preview.webp`,
      theme: { preset: 'thuy-mac', moveSprite: `${ink}/effects/move-effect.png`, accent: '#b23a2a' }
    },
    {
      slug: 'thuy-mac-xq-capture', name: 'Ăn quân Thủy Mặc', category: 'XQ_CAPTURE_EFFECT', price: 120,
      description: 'Mực đen và chu sa nổ tung, thư pháp "Ăn Tốt", "Ăn Xe", "Chiếu Tướng" hiện trên bàn.',
      previewImage: `${ink}/shop/composite-preview.webp`,
      theme: { preset: 'thuy-mac', captureSprite: `${ink}/effects/capture-effect.png`, announcementMs: 2600, accent: '#b23a2a' }
    },
    {
      slug: 'thuy-mac-xq-sound', name: 'Âm thanh Thủy Mặc', category: 'XQ_SOUND', price: 70,
      description: 'Tiếng gỗ gõ, tiếng quân trầm và ba nốt ngũ cung cho chiếu tướng, thắng ván.',
      previewImage: `${ink}/shop/composite-preview.webp`,
      theme: { preset: 'thuy-mac', moveSound: `${ink}/audio/move.ogg`, captureSound: `${ink}/audio/capture.ogg`, checkSound: `${ink}/audio/check-win.ogg` }
    },
    {
      slug: 'thuy-mac-xq-board-frame', name: 'Khung bàn Mực Cổ', category: 'XQ_BOARD_FRAME', price: 180,
      description: 'Viền giấy cũ vấy mực, góc khắc triện và dải tọa độ i–a ở mép dưới.',
      theme: { preset: 'thuy-mac', frame: '#241f1a', accent: '#c9a86a', frameImage: `${ink}/board/board-frame.png` }
    },
    {
      slug: 'thuy-mac-xq-player-frame', name: 'Khung người chơi Bút Mực', category: 'XQ_PLAYER_FRAME', price: 140,
      description: 'Khung hồ sơ viền mực vàng cổ, avatar vòng ensō dày 24px.',
      previewImage: `${ink}/shop/composite-preview.webp`,
      theme: { preset: 'thuy-mac', frame: '#181512', accent: '#c9a86a', frameImage: `${ink}/panel/player-frame.png`, avatarFrame: `${ink}/panel/avatar-frame.png` }
    }
  ]
  for (const [index, sample] of xiangqi.entries()) {
    await prisma.skinItem.upsert({
      where: { slug: sample.slug },
      update: {
        name: sample.name, category: sample.category, description: sample.description, game: 'XIANGQI', sellIndividually: false,
        previewImage: (sample as { previewImage?: string }).previewImage,
        theme: sample.theme as Prisma.InputJsonValue
      },
      create: { ...xqCommon, ...sample, sortOrder: index + 100, theme: sample.theme as Prisma.InputJsonValue }
    })
  }

  const mot = '/skins/uno'
  const neon = `${mot}/neon`
  const unoCommon = { collection: 'Neon Party MỘT!', rarity: 'EPIC', active: true, featured: true, previewImage: `${neon}/table/table-landscape.webp`, game: 'UNO', sellIndividually: false }
  const unoSkins = [
    {
      slug: 'mot-neon-table', name: 'Bàn Neon Party', category: 'UNO_TABLE', price: 250,
      description: 'Bàn nỉ neon viền sáng cyan và magenta, mặt ngang 16:9 và dọc 9:16.',
      theme: { preset: 'uno-neon', unoTableLandscape: `${neon}/table/table-landscape.webp`, unoTablePortrait: `${neon}/table/table-portrait.webp`, accent: '#00dcff' }
    },
    {
      slug: 'mot-neon-cards', name: 'Bộ bài Neon Party', category: 'UNO_CARDS', price: 180,
      description: 'Mặt sau neon MỘT! vòng sáng, dùng chung 54 mặt trước chuẩn của MỘT!.',
      theme: { preset: 'uno-neon', unoCardBack: `${neon}/cards/card-back-neon.webp` }
    },
    {
      slug: 'mot-neon-ui', name: 'Giao diện Neon Party', category: 'UNO_UI', price: 120,
      description: 'Nút MỘT!, vòng chọn màu, khung avatar và banner neon.',
      theme: { preset: 'uno-neon', unoUiBase: neon }
    },
    {
      slug: 'mot-neon-sound', name: 'Âm thanh MỘT!', category: 'UNO_SOUND', price: 60,
      description: 'Âm rút/đánh bài, hô MỘT!, tới lượt, thắng thua của MỘT!.',
      theme: { preset: 'uno-neon', unoSfxBase: `${mot}/default/sfx` }
    }
  ]
  for (const [index, sample] of unoSkins.entries()) {
    await prisma.skinItem.upsert({
      where: { slug: sample.slug },
      update: {
        name: sample.name, category: sample.category, description: sample.description, game: 'UNO', sellIndividually: false,
        previewImage: (sample as { previewImage?: string }).previewImage ?? unoCommon.previewImage,
        theme: sample.theme as Prisma.InputJsonValue
      },
      create: { ...unoCommon, ...sample, sortOrder: index + 200, theme: sample.theme as Prisma.InputJsonValue }
    })
  }

  // Bundles: one product per game made from the seeded components above.
  const bundleDefs = [
    { slug: 'sakura-da-nguyet', game: 'CHESS', name: 'Sakura Dạ Nguyệt', description: 'Bộ cờ vua đêm hoa anh đào: bàn, quân, hiệu ứng, âm thanh và khung đầy đủ.', rarity: 'EPIC', price: 400, previewImage: background, sortOrder: 0, slugs: samples.map(s => s.slug) },
    { slug: 'thuy-mac-co-tuong', game: 'XIANGQI', name: 'Thủy Mặc Cờ Tướng', description: 'Bộ cờ tướng thủy mặc đầy đủ bàn, quân hai phe, hiệu ứng và khung.', rarity: 'LEGENDARY', price: 400, previewImage: `${ink}/shop/shop-cover.webp`, sortOrder: 0, slugs: xiangqi.map(s => s.slug) },
    { slug: 'mot-neon-party', game: 'UNO', name: 'Neon Party MỘT!', description: 'Bộ MỘT! neon: bàn, mặt sau bài, giao diện và âm thanh đầy đủ.', rarity: 'EPIC', price: 400, previewImage: `${neon}/table/table-landscape.webp`, sortOrder: 0, slugs: unoSkins.map(s => s.slug) }
  ]
  for (const def of bundleDefs) {
    const { slugs, ...bundleData } = def
    const bundle = await prisma.skinBundle.upsert({
      where: { slug: def.slug },
      update: { name: bundleData.name, description: bundleData.description, rarity: bundleData.rarity, previewImage: bundleData.previewImage },
      create: { ...bundleData, active: true }
    })
    const skins = await prisma.skinItem.findMany({ where: { slug: { in: slugs } } })
    // Upsert per category instead of delete+createMany: two server processes booting at
    // once (e.g. tsx watch restarts) used to interleave delete/create and crash on the
    // (bundleId, category) unique constraint, taking the whole server down at startup.
    for (const skin of skins) {
      await prisma.skinBundleItem.upsert({
        where: { bundleId_category: { bundleId: bundle.id, category: skin.category } },
        create: { bundleId: bundle.id, skinId: skin.id, category: skin.category, weight: 1 },
        update: { skinId: skin.id, weight: 1 }
      })
    }
    await prisma.skinBundleItem.deleteMany({
      where: { bundleId: bundle.id, category: { notIn: skins.map(skin => skin.category) } }
    })
  }

  const { seedTopupPackages } = await import('../payments/payments.service.js')
  await seedTopupPackages(prisma)
}
