import type { CSSProperties } from 'react'
import type { SkinCategory, SkinLoadout, XiangqiPieceImages, XiangqiPieceKey } from '@multigame/contracts/cosmetics'
import type { XiangqiColor, XiangqiPieceType } from '@multigame/contracts/xiangqi'
import { mediaUrl } from '../../utils/media'

// Xiangqi cosmetics are namespaced with the XQ_ prefix so a player can equip a
// chess loadout and a xiangqi loadout at the same time. Both are stored through
// the same inventory/equip API; no game state ever carries them.
export type XiangqiSlot = 'board' | 'pieces' | 'move' | 'capture' | 'sound' | 'boardFrame' | 'playerFrame'

export const XQ_CATEGORY: Record<XiangqiSlot, SkinCategory> = {
  board: 'XQ_BOARD', pieces: 'XQ_PIECES', move: 'XQ_MOVE_EFFECT', capture: 'XQ_CAPTURE_EFFECT',
  sound: 'XQ_SOUND', boardFrame: 'XQ_BOARD_FRAME', playerFrame: 'XQ_PLAYER_FRAME'
}
export const XQ_CATEGORIES: SkinCategory[] = Object.values(XQ_CATEGORY)
export const XQ_CATEGORY_LABELS: Record<string, string> = {
  XQ_BOARD: 'Bàn cờ tướng', XQ_PIECES: 'Quân cờ tướng', XQ_MOVE_EFFECT: 'Hiệu ứng nước đi',
  XQ_CAPTURE_EFFECT: 'Hiệu ứng ăn quân', XQ_SOUND: 'Âm thanh cờ tướng',
  XQ_BOARD_FRAME: 'Khung bàn tướng', XQ_PLAYER_FRAME: 'Khung người chơi tướng'
}
export const isXiangqiCategory = (category: SkinCategory | string): boolean => category.startsWith('XQ_')

export type XiangqiSkin = {
  active: boolean
  preset: 'classic' | 'thuy-mac'
  background?: string
  boardImage?: string
  gridImage?: string
  boardFrameImage?: string
  playerFrameImage?: string
  avatarFrameImage?: string
  moveSprite?: string
  captureSprite?: string
  sounds: { move?: string; capture?: string; check?: string }
  pieces: XiangqiPieceImages
  accent?: string
  announcementMs: number
}

export const EMPTY_XIANGQI_SKIN: XiangqiSkin = { active: false, preset: 'classic', pieces: {}, sounds: {}, announcementMs: 2600 }

export function resolveXiangqiSkin(loadout: SkinLoadout = {}): XiangqiSkin {
  const board = loadout.XQ_BOARD?.theme, pieces = loadout.XQ_PIECES?.theme, move = loadout.XQ_MOVE_EFFECT?.theme,
    capture = loadout.XQ_CAPTURE_EFFECT?.theme, sound = loadout.XQ_SOUND?.theme,
    boardFrame = loadout.XQ_BOARD_FRAME?.theme, playerFrame = loadout.XQ_PLAYER_FRAME?.theme
  // Any XQ slot can carry the preset; the player may own only the frame or the
  // sound pack, and that must still count as the Thủy Mặc look.
  const preset = [capture, board, pieces, move, sound, boardFrame, playerFrame]
    .map(theme => theme?.preset).find(Boolean)
  const active = XQ_CATEGORIES.some(category => Boolean(loadout[category])) && preset === 'thuy-mac'
  return {
    active,
    preset: preset === 'thuy-mac' ? 'thuy-mac' : 'classic',
    background: board?.backgroundImage ?? boardFrame?.backgroundImage,
    boardImage: board?.boardImage ?? board?.boardTexture,
    gridImage: board?.gridImage,
    boardFrameImage: boardFrame?.frameImage,
    playerFrameImage: playerFrame?.frameImage,
    avatarFrameImage: playerFrame?.avatarFrame,
    moveSprite: move?.moveSprite,
    captureSprite: capture?.captureSprite,
    sounds: { move: sound?.moveSound, capture: sound?.captureSound, check: sound?.checkSound },
    pieces: pieces?.pieces ?? {},
    accent: board?.accent ?? capture?.accent ?? boardFrame?.accent ?? playerFrame?.accent,
    announcementMs: capture?.announcementMs ?? 2600
  }
}

export function xiangqiSkinStyle(skin: XiangqiSkin): CSSProperties {
  const variables: Record<string, string | undefined> = {
    '--xq-skin-board': skin.boardImage ? `url("${mediaUrl(skin.boardImage)}")` : undefined,
    '--xq-skin-grid': skin.gridImage ? `url("${mediaUrl(skin.gridImage)}")` : undefined,
    '--xq-skin-background': skin.background ? `url("${mediaUrl(skin.background)}")` : undefined,
    '--xq-skin-board-frame': skin.boardFrameImage ? `url("${mediaUrl(skin.boardFrameImage)}")` : undefined,
    '--xq-skin-player-frame': skin.playerFrameImage ? `url("${mediaUrl(skin.playerFrameImage)}")` : undefined,
    '--xq-skin-avatar-frame': skin.avatarFrameImage ? `url("${mediaUrl(skin.avatarFrameImage)}")` : undefined,
    '--xq-skin-accent': skin.accent
  }
  return Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== undefined)) as CSSProperties
}

export function xiangqiSkinClasses(skin: XiangqiSkin) {
  if (!skin.active) return ''
  return [
    'xq-skin-thuy-mac',
    skin.boardImage && 'xq-has-board-image',
    skin.gridImage && 'xq-has-grid-image',
    skin.boardFrameImage && 'xq-has-board-frame',
    skin.playerFrameImage && 'xq-has-player-frame',
    skin.avatarFrameImage && 'xq-has-avatar-frame',
    skin.moveSprite && 'xq-has-move-sprite',
    skin.captureSprite && 'xq-has-capture-sprite'
  ].filter(Boolean).join(' ')
}

const side = (color: XiangqiColor): 'red' | 'black' => color === 'r' ? 'red' : 'black'

export function xiangqiPieceImage(skin: XiangqiSkin, color: XiangqiColor, role: XiangqiPieceType | null): string | undefined {
  if (!skin.active) return undefined
  const key: XiangqiPieceKey = role ?? 'HIDDEN'
  const own = skin.pieces[side(color)]
  if (own?.[key]) return mediaUrl(own[key])
  if (key !== 'HIDDEN' && own?.HIDDEN) return mediaUrl(own.HIDDEN)
  const other = skin.pieces[side(color) === 'red' ? 'black' : 'red']
  return mediaUrl(other?.HIDDEN)
}
