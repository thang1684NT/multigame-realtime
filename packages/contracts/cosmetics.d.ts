export type SkinCategory = 'BOARD' | 'PIECES' | 'MOVE_EFFECT' | 'CAPTURE_EFFECT' | 'SOUND' | 'BOARD_FRAME' | 'PLAYER_FRAME'
export type SkinRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY'
export type SkinTheme = {
  captureEffect?: 'classic' | 'sakura-blossom'
  finisherEffect?: 'classic' | 'sakura-moonfall'
  announcementStyle?: 'classic' | 'sakura-scroll'
  announcementMs?: number
  effectIntensity?: number
  preset?: 'classic' | 'sakura' | 'ember' | 'aurora'
  sound?: 'classic' | 'bamboo' | 'soft' | 'crystal'
  backgroundImage?: string
  boardTexture?: string
  frameImage?: string
  boardLight?: string
  boardDark?: string
  accent?: string
  frame?: string
  whiteFill?: string
  whiteShade?: string
  blackFill?: string
  blackShade?: string
}
export type SkinItem = {
  id: string
  slug: string
  name: string
  description: string
  category: SkinCategory
  rarity: SkinRarity
  price: number
  active: boolean
  featured: boolean
  previewImage: string | null
  collection: string
  theme: SkinTheme
  sortOrder: number
  createdAt: string
  updatedAt: string
}
export type SkinLoadout = Partial<Record<SkinCategory, SkinItem>>
export type SkinInventory = {
  balance: number
  items: Array<{ skin: SkinItem; acquiredAt: string; paid: number }>
  equipped: SkinLoadout
}
export type WalletEntry = {
  id: string
  amount: number
  balanceAfter: number
  kind: string
  reason: string
  createdAt: string
}
export type SkinCatalog = { items: SkinItem[]; total: number; page: number; pageSize: number }
