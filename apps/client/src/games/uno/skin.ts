import type { SkinLoadout } from '@multigame/contracts/cosmetics'
import type { UnoCard, UnoColor } from '@multigame/contracts/uno'

export type UnoUiKey =
  | 'btnMot' | 'btnDraw' | 'btnPass' | 'colorPicker' | 'directionCw' | 'directionCcw'
  | 'avatarFrame' | 'turnGlow' | 'nameplate' | 'timerRing' | 'badgeStack' | 'bubbleMot'
  | 'bannerWin' | 'bannerLose' | 'pileSlot'
  | 'highlightRed' | 'highlightYellow' | 'highlightGreen' | 'highlightBlue' | 'highlightGold'

export type UnoSfxKey =
  | 'draw' | 'play' | 'flip' | 'shuffle' | 'click' | 'motCall' | 'turn' | 'invalid' | 'win' | 'lose'

export type UnoSkinConfig = {
  id: string
  name: string
  tableLandscape: string
  tablePortrait: string
  cardBack: string
  /** Base path holding the 54 face images shared by every skin. */
  cardFacesBase: string
  ui: Record<UnoUiKey, string>
  sfx: Record<UnoSfxKey, string>
}

const UI_FILES: Record<UnoUiKey, string> = {
  btnMot: 'btn-mot.png',
  btnDraw: 'btn-draw.png',
  btnPass: 'btn-pass.png',
  colorPicker: 'color-picker.png',
  directionCw: 'direction-cw.png',
  directionCcw: 'direction-ccw.png',
  avatarFrame: 'avatar-frame.png',
  turnGlow: 'turn-glow.png',
  nameplate: 'nameplate.png',
  timerRing: 'timer-ring.png',
  badgeStack: 'badge-stack.png',
  bubbleMot: 'bubble-mot.png',
  bannerWin: 'banner-win.png',
  bannerLose: 'banner-lose.png',
  pileSlot: 'pile-slot.png',
  highlightRed: 'highlight-red.png',
  highlightYellow: 'highlight-yellow.png',
  highlightGreen: 'highlight-green.png',
  highlightBlue: 'highlight-blue.png',
  highlightGold: 'highlight-gold.png'
}

const SFX_FILES: Record<UnoSfxKey, string> = {
  draw: 'draw-card.ogg',
  play: 'play-card.ogg',
  flip: 'flip-card.ogg',
  shuffle: 'shuffle.ogg',
  click: 'click.ogg',
  motCall: 'mot-call.ogg',
  turn: 'turn-ding.ogg',
  invalid: 'invalid.ogg',
  win: 'win.ogg',
  lose: 'lose.ogg'
}

function uiFromBase(base: string): Record<UnoUiKey, string> {
  return Object.fromEntries(
    Object.entries(UI_FILES).map(([key, file]) => [key, `${base}/ui/${file}`])
  ) as Record<UnoUiKey, string>
}

function sfxFromBase(base: string): Record<UnoSfxKey, string> {
  // Presets use the skin root, while the shop can supply the sound directory itself.
  const root = base.replace(/\/+$/, '')
  const directory = root.endsWith('/sfx') ? root : `${root}/sfx`
  return Object.fromEntries(
    Object.entries(SFX_FILES).map(([key, file]) => [key, `${directory}/${file}`])
  ) as Record<UnoSfxKey, string>
}

const DEFAULT_BASE = '/skins/uno/default'
const NEON_BASE = '/skins/uno/neon'

export const DEFAULT_UNO_SKIN: UnoSkinConfig = {
  id: 'mot-default',
  name: 'MỘT! Cổ Điển',
  tableLandscape: `${DEFAULT_BASE}/table/table-landscape.webp`,
  tablePortrait: `${DEFAULT_BASE}/table/table-portrait.webp`,
  cardBack: `${DEFAULT_BASE}/cards/card-back.webp`,
  cardFacesBase: `${DEFAULT_BASE}/cards`,
  ui: uiFromBase(DEFAULT_BASE),
  sfx: sfxFromBase(DEFAULT_BASE)
}

/** Neon Party skin: same face set as the default, neon back/table/UI (packed separately). */
export const NEON_UNO_SKIN: UnoSkinConfig = {
  id: 'mot-neon-party',
  name: 'Neon Party',
  tableLandscape: `${NEON_BASE}/table/table-landscape.webp`,
  tablePortrait: `${NEON_BASE}/table/table-portrait.webp`,
  cardBack: `${NEON_BASE}/cards/card-back-neon.webp`,
  cardFacesBase: `${DEFAULT_BASE}/cards`,
  ui: uiFromBase(NEON_BASE),
  sfx: sfxFromBase(DEFAULT_BASE)
}

/**
 * Merge the equipped UNO loadout (shop categories) over the preset base skin.
 * Equipping any Neon Party piece switches the whole look, mirroring how the
 * asset packs swap a single config object.
 */
export function resolveUnoSkin(loadout: SkinLoadout | undefined | null): UnoSkinConfig {
  if (!loadout) return DEFAULT_UNO_SKIN
  const themes = Object.values(loadout).map((item) => item?.theme).filter(Boolean)
  const preset = [...themes].reverse().find((theme) => theme?.preset === 'uno-neon' || theme?.preset === 'uno-default')?.preset
  const base = preset === 'uno-neon' ? NEON_UNO_SKIN : DEFAULT_UNO_SKIN
  const tableTheme = loadout.UNO_TABLE?.theme
  const cardsTheme = loadout.UNO_CARDS?.theme
  const uiTheme = loadout.UNO_UI?.theme
  const soundTheme = loadout.UNO_SOUND?.theme
  return {
    ...base,
    tableLandscape: tableTheme?.unoTableLandscape ?? base.tableLandscape,
    tablePortrait: tableTheme?.unoTablePortrait ?? base.tablePortrait,
    cardBack: cardsTheme?.unoCardBack ?? base.cardBack,
    ui: uiTheme?.unoUiBase ? uiFromBase(uiTheme.unoUiBase) : base.ui,
    sfx: soundTheme?.unoSfxBase ? sfxFromBase(soundTheme.unoSfxBase) : base.sfx
  }
}

export function unoFacePath(skin: UnoSkinConfig, card: UnoCard): string {
  if (card.type === 'WILD') return `${skin.cardFacesBase}/wild.webp`
  if (card.type === 'WILD_DRAW_FOUR') return `${skin.cardFacesBase}/wild-draw4.webp`
  const color = (card.color as string).toLowerCase()
  const value =
    card.type === 'NUMBER' ? String(card.value)
    : card.type === 'SKIP' ? 'skip'
    : card.type === 'REVERSE' ? 'reverse'
    : 'draw2'
  return `${skin.cardFacesBase}/${color}-${value}.webp`
}

const COLOR_LABELS: Record<UnoCard['color'], string> = {
  RED: 'Đỏ',
  YELLOW: 'Vàng',
  GREEN: 'Xanh lá',
  BLUE: 'Xanh dương',
  WILD: 'Đặc biệt'
}

export function colorLabel(color: UnoColor | null | undefined) {
  return color ? COLOR_LABELS[color] : null
}

export function unoCardLabel(card: UnoCard): string {
  if (card.type === 'WILD') return 'Lá đặc biệt đổi màu'
  if (card.type === 'WILD_DRAW_FOUR') return 'Lá đặc biệt rút bốn'
  const color = COLOR_LABELS[card.color] ?? card.color
  if (card.type === 'NUMBER') return `${color} ${card.value}`
  if (card.type === 'SKIP') return `${color} bỏ lượt`
  if (card.type === 'REVERSE') return `${color} đổi chiều`
  return `${color} rút hai`
}

export function isWildUnoCard(card: UnoCard): boolean {
  return card.type === 'WILD' || card.type === 'WILD_DRAW_FOUR'
}

/** Client mirror of the server matching rule, used only for hints/highlights. */
export function isPlayableUno(card: UnoCard, top: UnoCard | null, currentColor: string | null): boolean {
  if (isWildUnoCard(card)) return true
  if (!top) return true
  if (currentColor && card.color === currentColor) return true
  if (card.type === 'NUMBER' && top.type === 'NUMBER') return card.value === top.value
  return card.type === top.type
}
