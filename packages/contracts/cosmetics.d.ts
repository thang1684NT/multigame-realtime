export type XiangqiPieceKey = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P' | 'HIDDEN'
export type XiangqiPieceImages = Partial<Record<'red' | 'black', Partial<Record<XiangqiPieceKey, string>>>>
export type SkinCategory = 'BOARD' | 'PIECES' | 'MOVE_EFFECT' | 'CAPTURE_EFFECT' | 'SOUND' | 'BOARD_FRAME' | 'PLAYER_FRAME'
  | 'XQ_BOARD' | 'XQ_PIECES' | 'XQ_MOVE_EFFECT' | 'XQ_CAPTURE_EFFECT' | 'XQ_SOUND' | 'XQ_BOARD_FRAME' | 'XQ_PLAYER_FRAME'
  | 'UNO_TABLE' | 'UNO_CARDS' | 'UNO_UI' | 'UNO_SOUND'
export type SkinRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY'
export type SkinTheme = {
  captureEffect?: 'classic' | 'sakura-blossom'
  finisherEffect?: 'classic' | 'sakura-moonfall'
  announcementStyle?: 'classic' | 'sakura-scroll'
  announcementMs?: number
  effectIntensity?: number
  preset?: 'classic' | 'sakura' | 'ember' | 'aurora' | 'thuy-mac' | 'uno-default' | 'uno-neon'
  unoTableLandscape?: string
  unoTablePortrait?: string
  unoCardBack?: string
  unoUiBase?: string
  unoSfxBase?: string
  sound?: 'classic' | 'bamboo' | 'soft' | 'crystal'
  backgroundImage?: string
  boardTexture?: string
  boardImage?: string
  gridImage?: string
  pieces?: XiangqiPieceImages
  moveSprite?: string
  captureSprite?: string
  moveSound?: string
  captureSound?: string
  checkSound?: string
  avatarFrame?: string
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
export type SkinGame = 'CHESS' | 'XIANGQI' | 'UNO'
export type SkinItem = {
  id: string
  slug: string
  name: string
  description: string
  game: string
  category: SkinCategory
  rarity: SkinRarity
  price: number
  /** Price in Vang when acceptsXu is false; price is always the Vang price. */
  acceptsXu: boolean
  xuPrice: number
  active: boolean
  featured: boolean
  sellIndividually: boolean
  previewImage: string | null
  collection: string
  theme: SkinTheme
  sortOrder: number
  createdAt: string
  updatedAt: string
}
export type SkinBundle = {
  id: string
  slug: string
  game: SkinGame
  name: string
  description: string
  rarity: SkinRarity
  price: number
  version: number
  active: boolean
  previewImage: string | null
  sortOrder: number
  items: SkinItem[]
  owned: boolean
  ownedCount: number
  missingCount: number
  completionPrice: number
  equipped: boolean
  createdAt: string
  updatedAt: string
}
export type BundleQuote = {
  bundleId: string
  listPrice: number
  discount: number
  payable: number
  alreadyOwnedCount: number
  missingCount: number
  balance: number
  missingCoins: number
  owned: boolean
  expiresInSeconds: number
}
export type TopupPackage = {
  id: string
  slug: string
  name: string
  amountVnd: number
  coins: number
  version: number
  active: boolean
  sortOrder: number
}
export type TopupOrderView = {
  id: string
  orderCode: string
  amountVnd: number
  coins: number
  status: string
  checkoutUrl: string | null
  qrCode: string | null
  expiresAt: string | null
  paidAt: string | null
  creditedAt: string | null
  createdAt: string
}
export type SkinLoadout = Partial<Record<SkinCategory, SkinItem>>
export type SkinInventory = {
  /** Vang balance (top-up coin). */
  balance: number
  /** Xu balance (casual-play coin). */
  xuBalance: number
  items: Array<{ skin: SkinItem; acquiredAt: string; paid: number }>
  equipped: SkinLoadout
  equippedByGame?: Partial<Record<SkinGame, SkinLoadout>>
  bundles?: SkinBundle[]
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

/** Xu wallet view: available balance plus xu currently locked in active stakes. */
export type XuWalletView = {
  balance: number
  held: number
  /** Vang -> Xu exchange rate (1 Vang = xuPerVang Xu). */
  xuPerVang: number
  newbieGrant: number
  dailyGrant: number
  /** True when today's Vietnam-calendar daily grant was already claimed. */
  dailyClaimedToday: boolean
}
export type XuLedgerEntry = {
  id: string
  amount: number
  balanceAfter: number
  kind: string
  reason: string
  createdAt: string
}
export type XuLedger = { items: XuLedgerEntry[]; total: number; page: number; pageSize: number; pageCount: number }

export type DailyMission = {
  id: string
  title: string
  description: string
  progress: number
  target: number
  reward: number
  completed: boolean
  claimed: boolean
}
export type DailyMissionsView = { dateKey: string; missions: DailyMission[] }
export type DailyMissionClaim = { alreadyClaimed: boolean; credited: number; xuBalance: number }
